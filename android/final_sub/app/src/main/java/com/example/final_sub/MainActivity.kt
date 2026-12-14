package com.example.final_sub

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import android.widget.Button
import android.widget.CheckBox
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import android.widget.Toast

class MainActivity : AppCompatActivity() {

    private lateinit var radioGroupGrade: RadioGroup
    private lateinit var chkAndroid: CheckBox
    private lateinit var chkWebApp: CheckBox
    private lateinit var chkJs: CheckBox
    private lateinit var chkPython: CheckBox
    private lateinit var chkAi: CheckBox
    private lateinit var btnSubmit: Button
    private lateinit var textResult: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContentView(R.layout.activity_main)
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.main)) { v, insets ->
            val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(systemBars.left, systemBars.top, systemBars.right, systemBars.bottom)
            insets
        }

        radioGroupGrade = findViewById(R.id.radioGroupGrade)
        chkAndroid = findViewById(R.id.chkAndroid)
        chkWebApp = findViewById(R.id.chkWebApp)
        chkJs = findViewById(R.id.chkJs)
        chkPython = findViewById(R.id.chkPython)
        chkAi = findViewById(R.id.chkAi)
        btnSubmit = findViewById(R.id.btnSubmit)
        textResult = findViewById(R.id.textResult)

        btnSubmit.setOnClickListener {
            val selectedRadioId = radioGroupGrade.checkedRadioButtonId
            val gradeText = if (selectedRadioId != -1) {
                findViewById<RadioButton>(selectedRadioId).text.toString()
            } else {
                "미선택"
            }

            val selectedSubjects = mutableListOf<String>()
            if (chkAndroid.isChecked) selectedSubjects.add("안드로이드앱")
            if (chkWebApp.isChecked) selectedSubjects.add("웹앱")
            if (chkJs.isChecked) selectedSubjects.add("자바스크립트")
            if (chkPython.isChecked) selectedSubjects.add("파이썬")
            if (chkAi.isChecked) selectedSubjects.add("인공지능")

            if (selectedSubjects.size < 2) {
                Toast.makeText(this, "⚠ 2개 이상 선택해 주세요!", Toast.LENGTH_SHORT).show()
                textResult.text = "⚠ 제출 실패: 최소 2개 이상 선택해야 합니다."
                return@setOnClickListener
            }

            val subjectText = selectedSubjects.joinToString(", ")
            textResult.text = "=== [제출 성공] ===\n• 학년: $gradeText\n• 과목: $subjectText"
            Toast.makeText(this, "설문이 제출되었습니다!", Toast.LENGTH_SHORT).show()
        }
    }
}