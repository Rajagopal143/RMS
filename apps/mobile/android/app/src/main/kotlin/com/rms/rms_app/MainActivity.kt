package com.rms.rms_app

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbEndpoint
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Printing from the phone. Receipt printers take ESC/POS bytes, which the RMS screens prepare; this sends them
 * to a USB printer on an OTG cable or a paired Bluetooth printer. (Network printers are reached from Dart.)
 */
class MainActivity : FlutterActivity() {
    private val work = Executors.newSingleThreadExecutor()
    private val usbPermission = "com.rms.app.USB_PERMISSION"

    /** The serial-port profile Bluetooth receipt printers speak. */
    private val spp: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "rms/printers").setMethodCallHandler { call, result ->
            val address = call.argument<String>("address") ?: ""
            val bytes = call.argument<ByteArray>("bytes") ?: ByteArray(0)
            when (call.method) {
                "listUsb" -> result.success(listUsb())
                "printUsb" -> printUsb(address, bytes, result)
                "listBluetooth" -> listBluetooth(result)
                "printBluetooth" -> printBluetooth(address, bytes, result)
                else -> result.notImplemented()
            }
        }
    }

    // ---- USB (OTG) ----

    private val usb: UsbManager get() = getSystemService(Context.USB_SERVICE) as UsbManager

    /** Where to send bytes: a bulk OUT endpoint, on the printer interface if the device has one. */
    private fun outEndpoint(device: UsbDevice): Pair<UsbInterface, UsbEndpoint>? {
        val interfaces = (0 until device.interfaceCount).map { device.getInterface(it) }
            .sortedBy { if (it.interfaceClass == UsbConstants.USB_CLASS_PRINTER) 0 else 1 }
        for (intf in interfaces) {
            for (i in 0 until intf.endpointCount) {
                val ep = intf.getEndpoint(i)
                if (ep.type == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.direction == UsbConstants.USB_DIR_OUT) return intf to ep
            }
        }
        return null
    }

    private fun usbId(d: UsbDevice) = "usb:%04x:%04x".format(d.vendorId, d.productId)

    private fun usbName(d: UsbDevice): String {
        val name = try {
            listOfNotNull(d.manufacturerName, d.productName).joinToString(" ").trim()
        } catch (_: SecurityException) {
            ""
        }
        return name.ifBlank { "USB printer %04x:%04x".format(d.vendorId, d.productId) }
    }

    private fun printableUsb() = usb.deviceList.values.filter { outEndpoint(it) != null }

    private fun listUsb(): List<Map<String, String>> = printableUsb().map { mapOf("id" to usbId(it), "name" to usbName(it)) }

    /** "usb:VID:PID" picks that printer; empty picks whichever printer is plugged in. */
    private fun findUsb(address: String): UsbDevice? {
        val devices = printableUsb()
        if (address.isBlank()) return devices.firstOrNull()
        return devices.firstOrNull { usbId(it).equals(address, ignoreCase = true) }
    }

    private fun withUsbPermission(device: UsbDevice, then: (Boolean) -> Unit) {
        if (usb.hasPermission(device)) return then(true)
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (intent.action != usbPermission) return
                unregisterReceiver(this)
                then(intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false))
            }
        }
        val filter = IntentFilter(usbPermission)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED) else registerReceiver(receiver, filter)
        val flags = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        usb.requestPermission(device, PendingIntent.getBroadcast(this, 0, Intent(usbPermission).setPackage(packageName), flags))
    }

    private fun printUsb(address: String, bytes: ByteArray, result: MethodChannel.Result) {
        val device = findUsb(address)
            ?: return result.error("missing", "No USB printer found. Plug it in with the OTG cable and switch it on.", null)
        withUsbPermission(device) { allowed ->
            if (!allowed) {
                runOnUiThread { result.error("denied", "Allow RMS to use the USB printer when Android asks, then print again.", null) }
                return@withUsbPermission
            }
            work.execute {
                val (intf, ep) = outEndpoint(device)!!
                val connection = usb.openDevice(device)
                if (connection == null) {
                    runOnUiThread { result.error("open", "Couldn't open the USB printer. Unplug it and plug it in again.", null) }
                    return@execute
                }
                try {
                    connection.claimInterface(intf, true)
                    var offset = 0
                    while (offset < bytes.size) {
                        val sent = connection.bulkTransfer(ep, bytes, offset, minOf(16384, bytes.size - offset), 5000)
                        if (sent <= 0) throw IllegalStateException("the printer stopped taking data")
                        offset += sent
                    }
                    runOnUiThread { result.success(true) }
                } catch (e: Exception) {
                    runOnUiThread { result.error("usb", "USB printing failed: ${e.message}", null) }
                } finally {
                    connection.releaseInterface(intf)
                    connection.close()
                }
            }
        }
    }

    // ---- Bluetooth ----

    private val bluetooth: BluetoothAdapter? get() = (getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter

    @SuppressLint("MissingPermission")
    private fun listBluetooth(result: MethodChannel.Result) {
        val adapter = bluetooth ?: return result.success(emptyList<Map<String, String>>())
        try {
            if (!adapter.isEnabled) return result.error("off", "Turn on Bluetooth to see paired printers.", null)
            result.success(adapter.bondedDevices.map { mapOf("id" to it.address, "name" to (it.name ?: it.address)) })
        } catch (_: SecurityException) {
            result.error("permission", "Allow Nearby devices for RMS in the phone's settings to use Bluetooth printers.", null)
        }
    }

    @SuppressLint("MissingPermission")
    private fun printBluetooth(address: String, bytes: ByteArray, result: MethodChannel.Result) {
        val adapter = bluetooth ?: return result.error("none", "This phone has no Bluetooth.", null)
        if (address.isBlank()) return result.error("address", "Pick the Bluetooth printer in Printers first.", null)
        work.execute {
            var socket: BluetoothSocket? = null
            try {
                if (!adapter.isEnabled) throw IllegalStateException("Bluetooth is off")
                socket = adapter.getRemoteDevice(address.uppercase()).createRfcommSocketToServiceRecord(spp)
                socket.connect()
                socket.outputStream.write(bytes)
                socket.outputStream.flush()
                // Let the printer take the last bytes before the link closes.
                Thread.sleep(400)
                runOnUiThread { result.success(true) }
            } catch (_: SecurityException) {
                runOnUiThread { result.error("permission", "Allow Nearby devices for RMS in the phone's settings to use Bluetooth printers.", null) }
            } catch (e: Exception) {
                runOnUiThread { result.error("bluetooth", "Can't reach the Bluetooth printer (${e.message}). Is it on and paired with this phone?", null) }
            } finally {
                try {
                    socket?.close()
                } catch (_: Exception) {
                }
            }
        }
    }
}
