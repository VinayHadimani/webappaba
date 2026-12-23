import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.Base64;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Server.java - Pure Java HTTP + RFC 6455 WebSocket Server for CineBook
 *
 * Serves the HTML/CSS/JavaScript frontend (index.html, style.css, app.js, assets/*)
 * and broadcasts live seat booking updates from BookingService.java over WebSockets
 * on the same port (default: http://localhost:8765/ and ws://localhost:8765/).
 *
 * Compile & Run:
 *   javac BookingService.java Server.java
 *   java Server
 */
public class Server {
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC5B11B";
    private static final int MAX_HISTORY = 150;

    private static final Pattern JSON_ACTION_PATTERN =
        Pattern.compile("\"action\"\\s*:\\s*\"([^\"]+)\"");
    private static final Pattern JSON_SEAT_PATTERN =
        Pattern.compile("\"seat\"\\s*:\\s*(-?\\d+)");
    private static final Pattern JSON_DURATION_PATTERN =
        Pattern.compile("\"duration\"\\s*:\\s*(-?\\d+)");
    private static final Pattern JSON_EVENT_PATTERN =
        Pattern.compile("\"event\"\\s*:\\s*\"([^\"]+)\"");
    private static final Pattern JSON_LOG_FEED_PATTERN =
        Pattern.compile("\"log_to_feed\"\\s*:\\s*(true|false)");

    private final Path baseDir;
    private final Path assetsDir;
    private final String host;
    private final int port;
    private final int holdSeconds;

    private final List<WsClient> clients = new CopyOnWriteArrayList<>();
    private final Object snapshotLock = new Object();
    private final Deque<String> history = new ArrayDeque<>();
    private String latestStateJson = null;
    private final AtomicBoolean autoDemoTriggered = new AtomicBoolean(false);
    private volatile boolean running = true;
    private ServerSocket serverSocket;
    private BookingService bookingService;

    public Server(String host, int port, int holdSeconds) {
        this.baseDir = Paths.get("").toAbsolutePath().normalize();
        this.assetsDir = this.baseDir.resolve("assets").normalize();
        this.host = host;
        this.port = port;
        this.holdSeconds = holdSeconds;
    }

    public void start() throws IOException {
        bookingService = new BookingService(holdSeconds, this::onBookingEvent);
        bookingService.emitWelcome();

        InetAddress bindAddr = InetAddress.getByName(host);
        serverSocket = new ServerSocket(port, 50, bindAddr);

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            running = false;
            try {
                if (serverSocket != null && !serverSocket.isClosed()) {
                    serverSocket.close();
                }
            } catch (IOException ignored) {
            }
        }));

        System.out.println("[CINEBOOK] Web App URL        : http://" + host + ":" + port + "/");
        System.out.println("[CINEBOOK] WebSocket Endpoint : ws://" + host + ":" + port + "/");
        System.out.println("[CINEBOOK] Press Ctrl+C to stop.");

        while (running) {
            try {
                Socket socket = serverSocket.accept();
                Thread connWorker = new Thread(() -> handleConnection(socket), "conn-" + socket.getPort());
                connWorker.setDaemon(true);
                connWorker.start();
            } catch (IOException e) {
                if (running) {
                    System.err.println("[CINEBOOK] Accept error: " + e.getMessage());
                }
            }
        }
    }

    private void onBookingEvent(String json) {
        String eventName = extractString(JSON_EVENT_PATTERN, json, "");
        boolean logToFeed = true;
        Matcher mFeed = JSON_LOG_FEED_PATTERN.matcher(json);
        if (mFeed.find()) {
            logToFeed = Boolean.parseBoolean(mFeed.group(1));
        }

        synchronized (snapshotLock) {
            if ("BOOKING_RESET".equals(eventName)) {
                history.clear();
            }
            if (json.contains("\"seats\":[")) {
                latestStateJson = json;
            }
            if (!"HOLD_TICK".equals(eventName) || logToFeed) {
                history.addLast(json);
                while (history.size() > MAX_HISTORY) {
                    history.removeFirst();
                }
            }
        }

        for (WsClient client : clients) {
            if (!client.sendText(json)) {
                clients.remove(client);
                client.closeQuietly();
            }
        }
    }

    private String buildSnapshotJson() {
        synchronized (snapshotLock) {
            StringBuilder sb = new StringBuilder(4096);
            sb.append("{\"event\":\"BOOKING_SNAPSHOT\",\"latest_state\":");
            sb.append(latestStateJson != null ? latestStateJson : "null");
            sb.append(",\"history\":[");
            boolean first = true;
            for (String item : history) {
                if (!first) sb.append(',');
                sb.append(item);
                first = false;
            }
            sb.append("]}");
            return sb.toString();
        }
    }

    private void handleConnection(Socket socket) {
        try {
            socket.setSoTimeout(0);
            BufferedInputStream bis = new BufferedInputStream(socket.getInputStream());
            OutputStream out = socket.getOutputStream();

            String requestLine = readLineAscii(bis);
            if (requestLine == null || requestLine.isEmpty()) {
                socket.close();
                return;
            }

            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readLineAscii(bis)) != null && !line.isEmpty()) {
                int colon = line.indexOf(':');
                if (colon > 0) {
                    String key = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                    String val = line.substring(colon + 1).trim();
                    headers.put(key, val);
                }
            }

            String[] parts = requestLine.split("\\s+");
            String rawPath = parts.length >= 2 ? parts[1] : "/";
            String pathOnly = rawPath.split("\\?", 2)[0];

            String upgrade = headers.getOrDefault("upgrade", "");
            if ("websocket".equalsIgnoreCase(upgrade)) {
                handleWebSocket(socket, bis, out, headers);
            } else {
                handleHttpGet(out, pathOnly);
                socket.close();
            }
        } catch (IOException ignored) {
            try {
                socket.close();
            } catch (IOException ignoreClose) {
            }
        }
    }

    private void handleHttpGet(OutputStream out, String pathOnly) throws IOException {
        if ("/favicon.ico".equals(pathOnly)) {
            writeHttpResponse(out, 204, "No Content", "text/plain; charset=utf-8", new byte[0]);
            return;
        }

        Path target = null;
        String contentType = "application/octet-stream";

        if ("/".equals(pathOnly) || "/index.html".equals(pathOnly)) {
            target = baseDir.resolve("index.html");
            contentType = "text/html; charset=utf-8";
        } else if ("/style.css".equals(pathOnly)) {
            target = baseDir.resolve("style.css");
            contentType = "text/css; charset=utf-8";
        } else if ("/app.js".equals(pathOnly)) {
            target = baseDir.resolve("app.js");
            contentType = "application/javascript; charset=utf-8";
        } else if (pathOnly.startsWith("/assets/")) {
            String rel = pathOnly.substring("/assets/".length());
            Path resolved = assetsDir.resolve(rel).normalize();
            if (resolved.startsWith(assetsDir) && Files.isRegularFile(resolved)) {
                target = resolved;
                contentType = guessMimeType(rel);
            }
        }

        if (target == null || !Files.isRegularFile(target)) {
            byte[] body = "404 Not Found".getBytes(StandardCharsets.UTF_8);
            writeHttpResponse(out, 404, "Not Found", "text/plain; charset=utf-8", body);
            return;
        }

        byte[] body = Files.readAllBytes(target);
        writeHttpResponse(out, 200, "OK", contentType, body);
    }

    private void writeHttpResponse(OutputStream out, int code, String reason, String contentType, byte[] body) throws IOException {
        String header = "HTTP/1.1 " + code + " " + reason + "\r\n"
            + "Content-Type: " + contentType + "\r\n"
            + "Content-Length: " + body.length + "\r\n"
            + "Cache-Control: no-store\r\n"
            + "Connection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.ISO_8859_1));
        if (body.length > 0) {
            out.write(body);
        }
        out.flush();
    }

    private String guessMimeType(String filename) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".webp")) return "image/webp";
        return "application/octet-stream";
    }

    private void handleWebSocket(Socket socket, BufferedInputStream bis, OutputStream out, Map<String, String> headers) throws IOException {
        String wsKey = headers.get("sec-websocket-key");
        if (wsKey == null || wsKey.isEmpty()) {
            socket.close();
            return;
        }

        String acceptKey;
        try {
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            byte[] digest = sha1.digest((wsKey + WS_GUID).getBytes(StandardCharsets.ISO_8859_1));
            acceptKey = Base64.getEncoder().encodeToString(digest);
        } catch (Exception e) {
            socket.close();
            return;
        }

        String handshake = "HTTP/1.1 101 Switching Protocols\r\n"
            + "Upgrade: websocket\r\n"
            + "Connection: Upgrade\r\n"
            + "Sec-WebSocket-Accept: " + acceptKey + "\r\n\r\n";
        out.write(handshake.getBytes(StandardCharsets.ISO_8859_1));
        out.flush();

        WsClient client = new WsClient(socket, out);
        clients.add(client);
        System.out.println("[CINEBOOK] Browser connected: " + socket.getRemoteSocketAddress() + " (total: " + clients.size() + ")");

        try {
            client.sendText(buildSnapshotJson());

            if (autoDemoTriggered.compareAndSet(false, true) && bookingService.getActiveRequests() == 0) {
                bookingService.startDemo(true);
            }

            DataInputStream dis = new DataInputStream(bis);
            while (running && !socket.isClosed()) {
                int b1 = dis.read();
                if (b1 == -1) break;
                int b2 = dis.read();
                if (b2 == -1) break;

                int opcode = b1 & 0x0F;
                boolean masked = (b2 & 0x80) != 0;
                long payloadLen = b2 & 0x7F;

                if (payloadLen == 126) {
                    payloadLen = dis.readUnsignedShort();
                } else if (payloadLen == 127) {
                    payloadLen = dis.readLong();
                }

                if (payloadLen < 0 || payloadLen > 1_048_576L) {
                    break;
                }

                byte[] maskKey = new byte[4];
                if (masked) {
                    dis.readFully(maskKey);
                }

                byte[] payload = new byte[(int) payloadLen];
                dis.readFully(payload);

                if (masked) {
                    for (int i = 0; i < payload.length; i++) {
                        payload[i] = (byte) (payload[i] ^ maskKey[i % 4]);
                    }
                }

                if (opcode == 0x8) {
                    client.sendFrame(0x8, new byte[0]);
                    break;
                } else if (opcode == 0x9) {
                    client.sendFrame(0xA, payload);
                } else if (opcode == 0x1) {
                    String msg = new String(payload, StandardCharsets.UTF_8);
                    handleClientMessage(msg);
                }
            }
        } catch (IOException ignored) {
        } finally {
            clients.remove(client);
            client.closeQuietly();
            System.out.println("[CINEBOOK] Browser disconnected: " + socket.getRemoteSocketAddress() + " (total: " + clients.size() + ")");
        }
    }

    private void handleClientMessage(String msg) {
        String action = extractString(JSON_ACTION_PATTERN, msg, "");
        int seat = extractInt(JSON_SEAT_PATTERN, msg, 0);
        int duration = extractInt(JSON_DURATION_PATTERN, msg, 0);
        if (seat < 0) seat = 0;
        if (seat > 5) seat = 5;
        if (duration < 0) duration = 0;
        if (duration > 999) duration = 999;

        if ("DEMO".equalsIgnoreCase(action)) {
            autoDemoTriggered.set(true);
        }
        bookingService.handleAction(action, seat, duration);
    }

    private static String extractString(Pattern p, String text, String fallback) {
        Matcher m = p.matcher(text);
        return m.find() ? m.group(1) : fallback;
    }

    private static int extractInt(Pattern p, String text, int fallback) {
        Matcher m = p.matcher(text);
        if (!m.find()) return fallback;
        try {
            return Integer.parseInt(m.group(1));
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static String readLineAscii(BufferedInputStream bis) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(128);
        int prev = -1;
        int cur;
        while ((cur = bis.read()) != -1) {
            if (cur == '\n') {
                byte[] raw = baos.toByteArray();
                int len = (prev == '\r' && raw.length > 0) ? raw.length - 1 : raw.length;
                return new String(raw, 0, len, StandardCharsets.ISO_8859_1);
            }
            baos.write(cur);
            prev = cur;
            if (baos.size() > 16384) {
                throw new IOException("HTTP header line too long");
            }
        }
        return baos.size() == 0 ? null : new String(baos.toByteArray(), StandardCharsets.ISO_8859_1);
    }

    private static class WsClient {
        private final Socket socket;
        private final OutputStream out;

        WsClient(Socket socket, OutputStream out) {
            this.socket = socket;
            this.out = out;
        }

        boolean sendText(String text) {
            return sendFrame(0x1, text.getBytes(StandardCharsets.UTF_8));
        }

        synchronized boolean sendFrame(int opcode, byte[] payload) {
            try {
                out.write(0x80 | (opcode & 0x0F));
                int len = payload.length;
                if (len < 126) {
                    out.write(len);
                } else if (len < 65536) {
                    out.write(126);
                    out.write((len >> 8) & 0xFF);
                    out.write(len & 0xFF);
                } else {
                    out.write(127);
                    long llen = len;
                    for (int shift = 56; shift >= 0; shift -= 8) {
                        out.write((int) ((llen >> shift) & 0xFF));
                    }
                }
                if (len > 0) {
                    out.write(payload);
                }
                out.flush();
                return true;
            } catch (IOException e) {
                return false;
            }
        }

        void closeQuietly() {
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }
    }

    public static void main(String[] args) throws IOException {
        String host = "localhost";
        int port = 8765;
        int holdSeconds = 120;

        for (int i = 0; i < args.length; i++) {
            if ("--host".equals(args[i]) && i + 1 < args.length) {
                host = args[++i];
            } else if ("--port".equals(args[i]) && i + 1 < args.length) {
                port = Integer.parseInt(args[++i]);
            } else if ("--hold-seconds".equals(args[i]) && i + 1 < args.length) {
                holdSeconds = Integer.parseInt(args[++i]);
            }
        }

        new Server(host, port, holdSeconds).start();
    }
}
