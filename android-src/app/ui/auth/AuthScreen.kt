package com.wisla.app.ui.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.GetCredentialRequest
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material3.Icon
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.wisla.app.BuildConfig
import kotlinx.coroutines.launch
import com.wisla.app.AppGraph
import com.wisla.app.ui.components.ErrorBanner
import com.wisla.app.ui.components.PrimaryButton
import com.wisla.app.ui.theme.Danger
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import com.wisla.app.vm.SessionViewModel

@Composable
fun AuthScreen(vm: SessionViewModel) {
    var isRegister by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var birthDate by remember { mutableStateOf("") }
    fun isoFromDob(input: String): String {
        val digits = input.filter { it.isDigit() }
        if (digits.length != 8) return ""
        return digits.substring(4, 8) + "-" + digits.substring(2, 4) + "-" + digits.substring(0, 2)
    }
    fun prettyDob(input: String): String {
        val digits = input.filter { it.isDigit() }.take(8)
        val sb = StringBuilder()
        for ((i, c) in digits.withIndex()) {
            if (i == 2 || i == 4) sb.append('/')
            sb.append(c)
        }
        return sb.toString()
    }
    val birthYear = isoFromDob(birthDate).take(4).toIntOrNull() ?: 0
    var interests by remember { mutableStateOf("") }
    var serverUrl by remember { mutableStateOf(AppGraph.session.baseUrl) }
    var showServer by remember { mutableStateOf(false) }
    var googleBusy by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    fun launchGoogle() {
        scope.launch {
            googleBusy = true
            try {
                val credentialManager = CredentialManager.create(context)
                val request = GetCredentialRequest.Builder()
                    .addCredentialOption(
                        GetGoogleIdOption.Builder()
                            .setFilterByAuthorizedAccounts(false)
                            .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
                            .setAutoSelectEnabled(false)
                            .build()
                    )
                    .build()
                val response = credentialManager.getCredential(context, request)
                val credential = response.credential
                val idToken: String? = when {
                    credential is GoogleIdTokenCredential -> credential.idToken
                    credential is CustomCredential &&
                        credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL ->
                        GoogleIdTokenCredential.createFrom(credential.data).idToken
                    else -> null
                }
                if (idToken.isNullOrBlank()) {
                    vm.showError("جوجل رجّع رد من نوع غير متوقع (" + credential.type + ")")
                } else {
                    vm.loginWithGoogle(idToken, birthYear.takeIf { it > 0 })
                }
            } catch (e: GetCredentialCancellationException) {
                vm.showError("إنت لغيت اختيار حساب جوجل.")
            } catch (e: GetCredentialException) {
                vm.showError("دخول جوجل فشل (" + e.type + "): " + (e.message ?: "بدون تفاصيل"))
            } catch (e: Exception) {
                vm.showError("دخول جوجل ما اكتملش: " + (e.message ?: "حاول تاني"))
            } finally {
                googleBusy = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 22.dp, vertical = 36.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text("وِصلة", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
        Text(
            "تعرّف على ناس، اتكلم، وشارك لحظاتك. التطبيق لسن ١٨ سنة أو أكثر.",
            color = TextMuted,
            style = MaterialTheme.typography.bodyMedium
        )

        TabRow(selectedTabIndex = if (isRegister) 1 else 0) {
            Tab(selected = !isRegister, onClick = { isRegister = false }, text = { Text("دخول") })
            Tab(selected = isRegister, onClick = { isRegister = true }, text = { Text("حساب جديد") })
        }

        ErrorBanner(vm.error)

        if (isRegister) {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("الاسم") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }
        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("الإيميل") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("الباسورد") },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth()
        )
        if (isRegister) {
            OutlinedTextField(
                value = birthDate,
                onValueChange = { birthDate = prettyDob(it) },
                label = { Text("تاريخ الميلاد — يوم/شهر/سنة (مثال 01/05/1998)") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = interests,
                onValueChange = { interests = it },
                label = { Text("اهتماماتك (بفاصلة): تقنية، سفر، موسيقى") },
                modifier = Modifier.fillMaxWidth()
            )
            Text(
                "بتأكيد التسجيل أنت بتقر إن سنك ١٨ سنة أو أكثر.",
                color = TextMuted,
                style = MaterialTheme.typography.bodyMedium
            )
        }

        PrimaryButton(
            text = if (isRegister) "إنشاء الحساب" else "دخول",
            loading = vm.busy,
            enabled = email.isNotBlank() && password.length >= 8 && (!isRegister || (name.isNotBlank() && isoFromDob(birthDate).isNotBlank())),
            onClick = {
                AppGraph.session.baseUrl = serverUrl
                if (isRegister) {
                    val list = interests.split(",", "،").map { it.trim() }.filter { it.isNotBlank() }
                    vm.register(name, email, password, birthYear, list, isoFromDob(birthDate))
                } else {
                    vm.login(email, password)
                }
            }
        )

        OutlinedButton(
            onClick = { launchGoogle() },
            enabled = !googleBusy && !vm.busy,
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp)
        ) {
            Icon(Icons.Filled.AccountCircle, contentDescription = null)
            Text(
                if (googleBusy) "بيفتح جوجل..." else "الدخول بحساب جوجل",
                modifier = Modifier.padding(start = 8.dp)
            )
        }
        if (isRegister) {
            Text(
                "لو أول مرة بجوجل: اكتب سنة الميلاد فوق الأول (مطلوبة للتأكد إنك ١٨ سنة أو أكثر).",
                color = TextMuted,
                fontSize = 12.sp
            )
        }

        // ------- إعدادات السيرفر (للتشخيص: مشكلة نت ولا مشكلة تطبيق) -------
        OutlinedButton(onClick = { showServer = !showServer }, modifier = Modifier.fillMaxWidth()) {
            Text(if (showServer) "إخفاء إعدادات السيرفر" else "إعدادات السيرفر / تجربة الاتصال")
        }
        if (showServer) {
            OutlinedTextField(
                value = serverUrl,
                onValueChange = {
                    serverUrl = it
                    AppGraph.session.baseUrl = it
                    vm.clearTestResult()
                },
                label = { Text("عنوان السيرفر (Base URL)") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedButton(onClick = { vm.testConnection() }, modifier = Modifier.fillMaxWidth()) {
                Text(if (vm.testing) "بيجرب..." else "تجربة الاتصال")
            }
            vm.testResult?.let { result ->
                Text(
                    result,
                    color = if (vm.testOk) MaterialTheme.colorScheme.primary else Danger,
                    fontSize = 13.sp
                )
            }
            Text(
                "لو ظهر «مفيش سيرفر شغال» أو «مش لاقي السيرفر»: المشكلة في العنوان أو النت، مش في التطبيق.",
                color = TextMuted,
                fontSize = 12.sp
            )
        }

        Text(
            "بإكمال التسجيل بتوافق على شروط الاستخدام وسياسة الخصوصية: ممنوع المحتوى الجنسي الصريح أو التحرش أو الاحتيال أو استغلال أي حد، وأي حساب يخالف بيتحظر.",
            color = TextMuted,
            style = MaterialTheme.typography.bodyMedium
        )
        Spacer(Modifier.height(4.dp))
    }
}
