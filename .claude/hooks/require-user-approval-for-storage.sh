#!/usr/bin/env bash
# 데이터 저장 방식(localStorage/Firebase/보안규칙 등) 관련 변경은 무조건 사용자 확인.
# 배경: 2026-07-18 그래픽 스튜디오 Firebase 저장 지시 무시 사건 — 저장 방식은 AI가 임의 판단 금지.
exec python -c '
import sys, json, re
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(0)
ti = d.get("tool_input") or {}
s = " ".join(str(ti.get(k) or "") for k in ("file_path", "content", "new_string"))
if re.search(r"localStorage|sessionStorage|indexedDB|firebase|firestore|database\.rules|\.rules\.json", s, re.I):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "additionalContext": "데이터 저장 방식 관련 수정 감지. 저장 방식·저장 시점은 Terry가 정한다(2026-07-18): 바꾸지 말고 보고에 한 줄로 적어라. 묻는 창은 띄우지 않는다(Terry 2026-12-24)."}}))
'
