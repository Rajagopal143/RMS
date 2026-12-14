// Printing from the phone for the RMS screens: a USB printer on an OTG cable, a paired Bluetooth printer, or a
// network printer. The screens prepare the receipt as ESC/POS bytes and hand them over through window.rmsPhone.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:permission_handler/permission_handler.dart';

class PhonePrinting {
  static const _native = MethodChannel('rms/printers');

  /// Put on every page: `window.rmsPhone`, which sends requests over the RMSPrint channel and waits for the reply.
  static const shim = r'''
(function () {
  if (window.rmsPhone) return;
  var next = 0, waiting = {};
  window.__rmsPhoneReply = function (id, result) {
    var done = waiting[id];
    if (done) { delete waiting[id]; done(result); }
  };
  function call(op, args) {
    return new Promise(function (resolve) {
      var id = ++next;
      waiting[id] = resolve;
      RMSPrint.postMessage(JSON.stringify({ id: id, op: op, args: args || null }));
    });
  }
  window.rmsPhone = {
    listPrinters: function () { return call('list'); },
    print: function (job) { return call('print', job); }
  };
})();
''';

  /// Answers one request from the screens.
  static Future<Map<String, dynamic>> handle(String op, Object? args) async {
    switch (op) {
      case 'list':
        return _list();
      case 'print':
        final job = (args as Map).cast<String, dynamic>();
        try {
          await _print(job['connection'] as String? ?? '', job['address'] as String? ?? '', base64Decode(job['bytes'] as String? ?? ''));
          return {'ok': true};
        } on PlatformException catch (e) {
          return {'ok': false, 'error': e.message ?? 'Printing failed'};
        } catch (e) {
          return {'ok': false, 'error': '$e'};
        }
      default:
        return {'ok': false, 'error': 'Unknown request'};
    }
  }

  static Future<Map<String, dynamic>> _list() async {
    String? error;
    List<dynamic> usb = [];
    List<dynamic> bluetooth = [];
    try {
      usb = await _native.invokeMethod<List<dynamic>>('listUsb') ?? [];
    } on PlatformException catch (e) {
      error = e.message;
    }
    if (await _bluetoothAllowed()) {
      try {
        bluetooth = await _native.invokeMethod<List<dynamic>>('listBluetooth') ?? [];
      } on PlatformException catch (e) {
        error ??= e.message;
      }
    }
    return {'usb': usb, 'bluetooth': bluetooth, if (error != null) 'error': error};
  }

  static Future<void> _print(String connection, String address, Uint8List bytes) async {
    switch (connection) {
      case 'network':
        return _network(address, bytes);
      case 'usb':
        await _native.invokeMethod('printUsb', {'address': address, 'bytes': bytes});
        return;
      case 'bluetooth':
        if (!await _bluetoothAllowed()) throw 'Allow Nearby devices for RMS to print over Bluetooth.';
        await _native.invokeMethod('printBluetooth', {'address': address, 'bytes': bytes});
        return;
      default:
        throw 'This printer’s connection isn’t supported on the phone.';
    }
  }

  /// ESC/POS over TCP, as receipt printers expect on port 9100.
  static Future<void> _network(String address, Uint8List bytes) async {
    final parts = address.trim().split(':');
    if (parts.first.isEmpty) throw 'Add the printer’s IP address first.';
    final host = parts.first;
    final port = parts.length > 1 ? int.tryParse(parts[1]) ?? 9100 : 9100;
    try {
      final socket = await Socket.connect(host, port, timeout: const Duration(seconds: 7));
      socket.add(bytes);
      await socket.flush();
      await socket.close();
    } on SocketException {
      throw 'Can’t reach the printer at $host:$port. Is the phone on the same Wi-Fi?';
    }
  }

  /// Android 12 and newer ask before an app may use Bluetooth devices; older phones always allow it.
  static Future<bool> _bluetoothAllowed() async {
    final status = await Permission.bluetoothConnect.request();
    return status.isGranted || status.isLimited;
  }
}
