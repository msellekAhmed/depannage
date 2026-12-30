package com.towzly.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity
import java.util.Locale

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createAlertsChannel()
    }

    /**
     * Canal des notifications push (nouvelle mission, dépanneur en route, prix annoncé…) :
     * priorité haute pour qu'elles s'affichent en bandeau avec le son, même application fermée.
     */
    private fun createAlertsChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val fr = Locale.getDefault().language == "fr"
        val channel = NotificationChannel(
            "towzly_alerts",
            if (fr) "Dépannages" else "Roadside assistance",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = if (fr) "Missions, suivi de votre dépannage et messages" else "Jobs, assistance tracking and messages"
            enableVibration(true)
        }
        getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
    }
}
