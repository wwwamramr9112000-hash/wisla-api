package com.wisla.app.ui.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted

/**
 * موافقة صريحة على الشروط وسياسة الخصوصية — بتظهر قبل استخدام التطبيق أول مرة،
 * والموافقة بتتخزن على الجهاز وعلى السيرفر.
 */
@Composable
fun ConsentScreen(busy: Boolean, onAccept: () -> Unit) {
    var showError by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Surface)
            .verticalScroll(rememberScrollState())
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text("قبل ما تبدأ", style = MaterialTheme.typography.titleLarge, color = TextMain)
        Text(
            "عشان تكمل في وصلة، لازم توافق على شروط الاستخدام وسياسة الخصوصية.",
            color = TextMuted,
            fontSize = 14.sp
        )
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("• التطبيق للأشخاص ١٨ سنة أو أكثر.", color = TextMain, fontSize = 14.sp)
            Text("• ممنوع أي محتوى غير قانوني أو مسيء أو تحرش.", color = TextMain, fontSize = 14.sp)
            Text("• تقدر تبلّغ أو تحظر أي مستخدم في أي وقت، والإشراف بيراجع البلاغات.", color = TextMain, fontSize = 14.sp)
            Text("• بنجمع الاسم والإيميل والصور والرسايل عشان نشغّل التطبيق، ومافيش بيع للبيانات.", color = TextMain, fontSize = 14.sp)
            Text("• تقدر تحذف حسابك وبياناتك في أي وقت من الإعدادات.", color = TextMain, fontSize = 14.sp)
        }
        Text(
            "الشروط الكاملة وسياسة الخصوصية منشورين على موقع التطبيق، وتقدر تقرأهم قبل الموافقة.",
            color = TextMuted,
            fontSize = 13.sp
        )
        if (showError) {
            Text("لازم توافق على الشروط عشان تكمل.", color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
        }
        Button(onClick = onAccept, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
            Text(if (busy) "لحظة..." else "أوافق على الشروط وسياسة الخصوصية")
        }
        TextButton(onClick = { showError = true }, modifier = Modifier.fillMaxWidth()) {
            Text("مش موافق", color = TextMuted)
        }
    }
}
