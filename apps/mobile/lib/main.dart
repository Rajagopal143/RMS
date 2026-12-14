// RMS for Android: one sign-in, then the right screens for the person.
//
// Waiters, cooks and packing staff get the staff screens (worker.<domain>); owners, managers and cashiers get
// billing, tables and reports (admin.<domain>). The screens are the same ones the website shows, opened in a
// full-screen web view that is already signed in, so every feature is there and updates with the website.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:permission_handler/permission_handler.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import 'printing.dart';

/// Where the server is. Change with `--dart-define=RMS_API=...` when building for another domain.
const apiBase = String.fromEnvironment('RMS_API', defaultValue: 'https://api.rms.makeyourb.com/api');
const adminUrl = String.fromEnvironment('RMS_ADMIN', defaultValue: 'https://admin.rms.makeyourb.com/');
const workerUrl = String.fromEnvironment('RMS_WORKER', defaultValue: 'https://worker.rms.makeyourb.com/');

const turmeric = Color(0xFFEDA100);
const ink = Color(0xFF14161A);
const paper = Color(0xFFF3F4F1);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.dark));
  runApp(const RmsApp());
}

// ---- Who is signed in ----

class Session {
  const Session({required this.token, required this.role, required this.name});
  final String token;
  final String role;
  final String name;

  /// Waiters, cooks and packing staff use the staff screens; everyone else runs the restaurant.
  bool get isStaff => const {'waiter', 'cook', 'packer'}.contains(role);
  String get home => isStaff ? workerUrl : adminUrl;
}

class ApiError implements Exception {
  ApiError(this.message);
  final String message;
  @override
  String toString() => message;
}

class Store {
  static const _storage = FlutterSecureStorage();

  static Future<Session?> load() async {
    final token = await _storage.read(key: 'token');
    final role = await _storage.read(key: 'role');
    final name = await _storage.read(key: 'name');
    if (token == null || role == null) return null;
    return Session(token: token, role: role, name: name ?? '');
  }

  static Future<void> save(Session s) async {
    await _storage.write(key: 'token', value: s.token);
    await _storage.write(key: 'role', value: s.role);
    await _storage.write(key: 'name', value: s.name);
  }

  static Future<void> clear() => _storage.deleteAll();
}

class Api {
  static Map<String, dynamic>? _decode(String body) {
    try {
      final data = jsonDecode(body);
      return data is Map<String, dynamic> ? data : null;
    } catch (_) {
      return null;
    }
  }

  static Future<Session> login(String user, String password) async {
    final http.Response res;
    try {
      res = await http
          .post(
            Uri.parse('$apiBase/auth/login'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'email': user.trim().toLowerCase(), 'password': password}),
          )
          .timeout(const Duration(seconds: 20));
    } on Exception {
      throw ApiError('Can’t reach the server. Check the internet and try again.');
    }
    final data = _decode(res.body);
    if (res.statusCode != 200 || data == null) throw ApiError((data?['error'] as String?) ?? 'Sign-in failed (${res.statusCode})');
    final u = data['user'] as Map<String, dynamic>;
    return Session(token: data['token'] as String, role: u['role'] as String, name: (u['name'] as String?) ?? '');
  }

  /// Whether the saved sign-in still works. Null means it was refused; a network failure keeps the session.
  static Future<Session?> check(Session s) async {
    try {
      final res = await http.get(Uri.parse('$apiBase/auth/me'), headers: {'Authorization': 'Bearer ${s.token}'}).timeout(const Duration(seconds: 15));
      if (res.statusCode == 401 || res.statusCode == 403) return null;
      return s;
    } on Exception {
      return s;
    }
  }
}

// ---- The app ----

class RmsApp extends StatefulWidget {
  const RmsApp({super.key});

  @override
  State<RmsApp> createState() => _RmsAppState();
}

class _RmsAppState extends State<RmsApp> {
  Session? _session;
  bool _checking = true;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final saved = await Store.load();
    final valid = saved == null ? null : await Api.check(saved);
    if (saved != null && valid == null) await Store.clear();
    if (mounted) {
      setState(() {
        _session = valid;
        _checking = false;
      });
    }
  }

  Future<void> _signedIn(Session s) async {
    await Store.save(s);
    setState(() => _session = s);
  }

  Future<void> _signedOut() async {
    await Store.clear();
    if (mounted) setState(() => _session = null);
  }

  @override
  Widget build(BuildContext context) {
    final Widget home;
    if (_checking) {
      home = const Scaffold(backgroundColor: paper, body: Center(child: CircularProgressIndicator(color: turmeric)));
    } else if (_session == null) {
      home = LoginScreen(onSignedIn: _signedIn);
    } else {
      home = WebShell(key: ValueKey(_session!.token), session: _session!, onSignedOut: _signedOut);
    }
    return MaterialApp(
      title: 'RMS',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: turmeric, primary: ink, surface: paper),
        scaffoldBackgroundColor: paper,
      ),
      home: home,
    );
  }
}

// ---- Sign in ----

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.onSignedIn});
  final Future<void> Function(Session) onSignedIn;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _user = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _hide = true;
  String? _error;

  @override
  void dispose() {
    _user.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_user.text.trim().isEmpty || _password.text.isEmpty) {
      setState(() => _error = 'Enter your username and password');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final session = await Api.login(_user.text, _password.text);
      await widget.onSignedIn(session);
    } on ApiError catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('RMS.', style: TextStyle(fontSize: 44, fontWeight: FontWeight.w800, color: ink)),
                  const SizedBox(height: 4),
                  const Text('Sign in to your restaurant', style: TextStyle(fontSize: 16, color: Colors.black54)),
                  const SizedBox(height: 28),
                  TextField(
                    controller: _user,
                    enabled: !_busy,
                    autocorrect: false,
                    enableSuggestions: false,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.next,
                    decoration: const InputDecoration(labelText: 'Username or email', border: OutlineInputBorder(), filled: true, fillColor: Colors.white),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _password,
                    enabled: !_busy,
                    obscureText: _hide,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _submit(),
                    decoration: InputDecoration(
                      labelText: 'Password',
                      border: const OutlineInputBorder(),
                      filled: true,
                      fillColor: Colors.white,
                      suffixIcon: IconButton(
                        tooltip: _hide ? 'Show password' : 'Hide password',
                        icon: Icon(_hide ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                        onPressed: () => setState(() => _hide = !_hide),
                      ),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 14),
                    Text(_error!, style: const TextStyle(color: Color(0xFFC8352B), fontWeight: FontWeight.w600)),
                  ],
                  const SizedBox(height: 22),
                  FilledButton(
                    onPressed: _busy ? null : _submit,
                    style: FilledButton.styleFrom(backgroundColor: ink, foregroundColor: Colors.white, minimumSize: const Size.fromHeight(52)),
                    child: _busy
                        ? const SizedBox(height: 22, width: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                        : const Text('Sign in', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                  ),
                  const SizedBox(height: 20),
                  const Text(
                    'Waiters, cooks and packing staff see their kitchen and table screens. Owners, managers and cashiers see billing, tables and reports.',
                    style: TextStyle(color: Colors.black45, fontSize: 13, height: 1.4),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ---- The screens ----

class WebShell extends StatefulWidget {
  const WebShell({super.key, required this.session, required this.onSignedOut});
  final Session session;
  final Future<void> Function() onSignedOut;

  @override
  State<WebShell> createState() => _WebShellState();
}

class _WebShellState extends State<WebShell> {
  late final WebViewController _web;
  late final Uri _start;
  bool _loading = true;
  String? _error;

  /// Only the RMS screens open inside the app.
  late final Set<String> _hosts = {Uri.parse(adminUrl).host, Uri.parse(workerUrl).host, Uri.parse(apiBase).host};

  @override
  void initState() {
    super.initState();
    // The screens take the sign-in from the # part of the address and remove it at once.
    _start = Uri.parse('${widget.session.home}#rms-token=${Uri.encodeComponent(widget.session.token)}');
    _web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(paper)
      // The screens tell the app when someone signs out (or the sign-in expires).
      ..addJavaScriptChannel('RMSApp', onMessageReceived: (m) {
        if (m.message == 'logout') unawaited(_signOut());
      })
      // Printing: the screens ask, the phone prints, the answer goes back to the page.
      ..addJavaScriptChannel('RMSPrint', onMessageReceived: (m) => unawaited(_printRequest(m.message)))
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (_) => setState(() {
            _loading = true;
            _error = null;
          }),
          onPageFinished: (_) {
            setState(() => _loading = false);
            unawaited(_web.runJavaScript(PhonePrinting.shim));
          },
          onWebResourceError: (e) {
            if (e.isForMainFrame ?? true) {
              setState(() {
                _loading = false;
                _error = 'Can’t reach the server. Check the internet and try again.';
              });
            }
          },
          onNavigationRequest: (request) {
            final host = Uri.tryParse(request.url)?.host ?? '';
            return host.isEmpty || _hosts.contains(host) ? NavigationDecision.navigate : NavigationDecision.prevent;
          },
        ),
      );
    final platform = _web.platform;
    if (platform is AndroidWebViewController) {
      platform.setMediaPlaybackRequiresUserGesture(false);
      // The voice assistant and photo screens ask for the microphone and camera.
      platform.setOnPlatformPermissionRequest((request) async {
        var allowed = true;
        for (final type in request.types) {
          if (type == WebViewPermissionResourceType.microphone) allowed = allowed && (await Permission.microphone.request()).isGranted;
          if (type == WebViewPermissionResourceType.camera) allowed = allowed && (await Permission.camera.request()).isGranted;
        }
        allowed ? await request.grant() : await request.deny();
      });
    }
    unawaited(_open());
  }

  /// Marks the web view as the RMS app (the screens then print through the phone), then opens the screens.
  Future<void> _open() async {
    final agent = await _web.getUserAgent();
    await _web.setUserAgent('${agent ?? ''} RMSApp/1.0');
    await _web.loadRequest(_start);
  }

  Future<void> _printRequest(String message) async {
    final Map<String, dynamic> request;
    try {
      request = (jsonDecode(message) as Map).cast<String, dynamic>();
    } catch (_) {
      return;
    }
    final result = await PhonePrinting.handle(request['op'] as String? ?? '', request['args']);
    await _web.runJavaScript('window.__rmsPhoneReply(${request['id']}, ${jsonEncode(result)});');
  }

  Future<void> _signOut() async {
    await _web.clearLocalStorage();
    await _web.clearCache();
    await WebViewCookieManager().clearCookies();
    await widget.onSignedOut();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (await _web.canGoBack()) {
          await _web.goBack();
        } else {
          await SystemNavigator.pop();
        }
      },
      child: Scaffold(
        body: SafeArea(
          child: Stack(
            children: [
              WebViewWidget(controller: _web),
              if (_loading) const Align(alignment: Alignment.topCenter, child: LinearProgressIndicator(minHeight: 3, color: turmeric, backgroundColor: Colors.transparent)),
              if (_error != null)
                Container(
                  color: paper,
                  alignment: Alignment.center,
                  padding: const EdgeInsets.all(28),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.wifi_off_rounded, size: 48, color: Colors.black45),
                      const SizedBox(height: 14),
                      Text(_error!, textAlign: TextAlign.center, style: const TextStyle(fontSize: 16)),
                      const SizedBox(height: 18),
                      FilledButton(
                        onPressed: () => _web.loadRequest(_start),
                        style: FilledButton.styleFrom(backgroundColor: ink, foregroundColor: Colors.white),
                        child: const Text('Try again'),
                      ),
                      TextButton(onPressed: _signOut, child: const Text('Sign out')),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
