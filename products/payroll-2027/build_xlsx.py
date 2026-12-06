"""2027 소상공인 인건비 자동계산 엑셀 생성기.

실행: python3 build_xlsx.py  ->  2027_인건비_자동계산기.xlsx
요율은 '설정' 시트에서 바꿀 수 있으며, 모든 계산은 엑셀 수식이다.
"""
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule

OUT = "2027_인건비_자동계산기.xlsx"
N_ROWS = 30  # 직원 입력 행 수

NAVY = "1F3A5F"
INPUT_FILL = PatternFill("solid", fgColor="FFF7D6")
HEAD_FILL = PatternFill("solid", fgColor=NAVY)
SUB_FILL = PatternFill("solid", fgColor="E8EEF5")
TOTAL_FILL = PatternFill("solid", fgColor="DDE7F0")
WHITE_BOLD = Font(bold=True, color="FFFFFF")
BOLD = Font(bold=True)
thin = Side(style="thin", color="BFC7D1")
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
WON = '#,##0"원"'
PCT = "0.000%"

wb = Workbook()

# ---------------------------------------------------------------- 안내
guide = wb.active
guide.title = "사용법"
lines = [
    ("2027 소상공인 인건비 자동계산기", Font(bold=True, size=16, color=NAVY)),
    ("2027년 최저임금 시급 10,700원(월 209시간 기준 2,236,300원) 반영", Font(size=11)),
    ("", None),
    ("■ 사용 순서", BOLD),
    ("1. [설정] 시트에서 상시근로자 5인 이상 여부와 산재보험 요율(근로복지공단 고지 요율)을 확인·입력합니다.", None),
    ("2. [급여계산] 시트의 노란 칸에 직원 이름, 시급, 1주 근무시간, 야간·연장·휴일 시간, 보험처리 방식을 입력합니다.", None),
    ("3. 주휴수당, 4대보험(근로자·사업주), 3.3% 원천징수, 퇴직금 적립액, 사장님 총 인건비가 자동 계산됩니다.", None),
    ("4. [최저임금 인상 영향] 시트에서 2026년 대비 2027년 인건비 증가액을 근무시간별로 확인합니다.", None),
    ("", None),
    ("■ 계산 기준", BOLD),
    ("· 월 환산 주수 = 365 ÷ 7 ÷ 12 ≈ 4.345주", None),
    ("· 주휴수당: 1주 소정근로 15시간 이상일 때, (주 소정근로시간 ÷ 40 × 8시간, 최대 8시간) × 시급", None),
    ("· 가산수당(통상임금의 50%): 상시근로자 5인 이상 사업장만 연장·야간(22~06시)·휴일 근로에 적용", None),
    ("· 4대보험: 1주 15시간 미만(월 60시간 미만) 근로자는 자동으로 제외", None),
    ("· 국민연금은 기준소득월액 상·하한을 적용, 보험료는 10원 미만 절사", None),
    ("· 퇴직금 적립: 1년 이상 근무 예정 + 주 15시간 이상인 경우 월 급여의 1/12 적립(참고용)", None),
    ("", None),
    ("■ 꼭 확인하세요", BOLD),
    ("· 근로소득세(간이세액표)는 포함하지 않았습니다. 월 급여 약 106만원 이하는 대부분 0원입니다.", None),
    ("· 장기요양보험료율·국민연금 상하한 등은 고시에 따라 바뀔 수 있으니 [설정] 시트에서 수정하세요.", None),
    ("· 본 자료는 인건비 예측·관리용 참고 도구이며, 노무·세무 자문을 대신하지 않습니다.", None),
]
for i, (text, font) in enumerate(lines, start=1):
    c = guide.cell(row=i, column=1, value=text)
    if font:
        c.font = font
guide.column_dimensions["A"].width = 110

# ---------------------------------------------------------------- 설정
cfg = wb.create_sheet("설정")
cfg["A1"] = "설정 (노란 칸만 수정)"
cfg["A1"].font = Font(bold=True, size=14, color=NAVY)
settings = [
    # name, label, value, fmt, note
    ("최저임금", "2027년 최저임금(시급)", 10700, WON, "2026.8.5 고용노동부 고시"),
    ("전년최저임금", "2026년 최저임금(시급)", 10320, WON, "비교용"),
    ("오인이상", "상시근로자 5인 이상 사업장?", "아니오", None, "'예'면 연장·야간·휴일 50% 가산"),
    ("주수", "월 환산 주수", "=365/7/12", "0.0000", "365÷7÷12"),
    ("연금율", "국민연금 보험료율(합계)", 0.10, PCT, "연금개혁법: 2026년 9.5% → 2027년 10%"),
    ("연금하한", "국민연금 기준소득월액 하한", 400000, WON, "매년 7월 조정 — 공단 고시 확인"),
    ("연금상한", "국민연금 기준소득월액 상한", 6370000, WON, "매년 7월 조정 — 공단 고시 확인"),
    ("건강율", "건강보험료율(합계)", 0.0719, PCT, "2027년 동결(건정심 2026.9.8 의결)"),
    ("요양율", "장기요양보험료율(소득 대비, 합계)", 0.009448, PCT, "2026년 값. 2027년 고시 시 수정"),
    ("고용근로자", "고용보험 실업급여(근로자)", 0.009, PCT, "근로자·사업주 각 0.9%"),
    ("고용사업주", "고용보험 실업급여+고용안정(사업주)", 0.0115, PCT, "150인 미만: 0.9% + 0.25%"),
    ("산재율", "산재보험료율(사업주 전액)", 0.008, PCT, "예시값 — 근로복지공단 고지 업종 요율로 변경"),
    ("소득세33", "사업소득 원천징수(소득세)", 0.03, PCT, "3.3% 중 소득세 3%"),
]
cfg.append([])
cfg.append(["항목", "값", "비고"])
for c in cfg[3]:
    c.fill, c.font, c.alignment, c.border = HEAD_FILL, WHITE_BOLD, CENTER, BOX
for name, label, value, fmt, note in settings:
    cfg.append([label, value, note])
    r = cfg.max_row
    vc = cfg.cell(row=r, column=2)
    if fmt:
        vc.number_format = fmt
    if not (isinstance(value, str) and value.startswith("=")):
        vc.fill = INPUT_FILL
    for col in range(1, 4):
        cfg.cell(row=r, column=col).border = BOX
    wb.defined_names[name] = DefinedName(name, attr_text=f"'설정'!$B${r}")
cfg.column_dimensions["A"].width = 36
cfg.column_dimensions["B"].width = 16
cfg.column_dimensions["C"].width = 46
dv_yn5 = DataValidation(type="list", formula1='"예,아니오"', allow_blank=False)
cfg.add_data_validation(dv_yn5)
dv_yn5.add("B6")

# ---------------------------------------------------------------- 급여계산
ws = wb.create_sheet("급여계산")
wb.move_sheet(ws, offset=-1)  # 사용법 다음 두번째로
headers = [
    # (header, width, kind) kind: in / calc
    ("직원 이름", 12, "in"),
    ("시급", 10, "in"),
    ("1주 소정\n근로시간", 9, "in"),
    ("월 야간\n시간(22~06)", 10, "in"),
    ("월 연장\n시간", 9, "in"),
    ("월 휴일\n시간", 9, "in"),
    ("보험처리\n(4대보험/3.3%/없음)", 14, "in"),
    ("퇴직금\n적립(Y/N)", 9, "in"),
    ("월 기본급", 12, "calc"),
    ("주휴수당", 11, "calc"),
    ("연장·휴일\n기본분", 11, "calc"),
    ("가산수당\n(5인 이상)", 11, "calc"),
    ("월 총급여\n(세전)", 13, "calc"),
    ("국민연금\n(근로자)", 11, "calc"),
    ("건강보험\n(근로자)", 11, "calc"),
    ("장기요양\n(근로자)", 10, "calc"),
    ("고용보험\n(근로자)", 10, "calc"),
    ("3.3%\n원천징수", 10, "calc"),
    ("근로자\n공제 합계", 11, "calc"),
    ("실지급액\n(소득세 별도)", 13, "calc"),
    ("사업주\n4대보험", 12, "calc"),
    ("퇴직금\n월 적립", 11, "calc"),
    ("사장님\n총 인건비", 13, "calc"),
    ("최저임금\n체크", 14, "calc"),
]
ws["A1"] = "2027 직원별 월 인건비 계산"
ws["A1"].font = Font(bold=True, size=14, color=NAVY)
ws["A2"] = "노란 칸만 입력하세요. 시급 미입력 행은 0으로 표시됩니다."
HR = 4
for i, (h, w, kind) in enumerate(headers, start=1):
    c = ws.cell(row=HR, column=i, value=h)
    c.fill = HEAD_FILL if kind == "calc" else PatternFill("solid", fgColor="8A6D1D")
    c.font, c.alignment, c.border = WHITE_BOLD, CENTER, BOX
    ws.column_dimensions[c.column_letter].width = w
ws.row_dimensions[HR].height = 42

first, last = HR + 1, HR + N_ROWS
samples = [
    ("홍길동", 10700, 20, 0, 0, 0, "3.3%", "N"),
    ("김알바", 11000, 30, 8, 4, 0, "4대보험", "Y"),
    ("이매니저", 12500, 40, 0, 8, 0, "4대보험", "Y"),
    ("박주말", 10700, 12, 0, 0, 0, "없음", "N"),
]
for r in range(first, last + 1):
    s = samples[r - first] if r - first < len(samples) else (None,) * 8
    for col in range(1, 9):
        c = ws.cell(row=r, column=col, value=s[col - 1])
        c.fill, c.border = INPUT_FILL, BOX
        if col == 2:
            c.number_format = WON
    R = str(r)
    B, C, D, E, F, G, H = (x + R for x in "BCDEFGH")
    ins = f'{G}="4대보험",{C}>=15'
    f = {
        "I": f"=ROUND({B}*{C}*주수,0)",
        "J": f"=IF({C}>=15,ROUND({B}*MIN({C},40)/40*8*주수,0),0)",
        "K": f"=ROUND({B}*({E}+{F}),0)",
        "L": f'=IF(오인이상="예",ROUND({B}*0.5*({D}+{E}+{F}),0),0)',
        "M": f"=I{R}+J{R}+K{R}+L{R}",
        "N": f"=IF(AND({ins}),ROUNDDOWN(MIN(MAX(M{R},연금하한),연금상한)*연금율/2,-1),0)",
        "O": f"=IF(AND({ins}),ROUNDDOWN(M{R}*건강율/2,-1),0)",
        "P": f"=IF(AND({ins}),ROUNDDOWN(M{R}*요양율/2,-1),0)",
        "Q": f"=IF(AND({ins}),ROUNDDOWN(M{R}*고용근로자,-1),0)",
        "R": f'=IF({G}="3.3%",ROUNDDOWN(M{R}*소득세33,-1)+ROUNDDOWN(ROUNDDOWN(M{R}*소득세33,-1)*0.1,-1),0)',
        "S": f"=SUM(N{R}:R{R})",
        "T": f"=M{R}-S{R}",
        "U": f"=IF(AND({ins}),N{R}+O{R}+P{R}+ROUNDDOWN(M{R}*고용사업주,-1)+ROUNDDOWN(M{R}*산재율,-1),0)",
        "V": f'=IF(AND({H}="Y",{C}>=15),ROUND(M{R}/12,0),0)',
        "W": f"=M{R}+U{R}+V{R}",
        "X": f'=IF({B}="","",IF({B}<최저임금,"⚠ 최저임금 미달","OK"))',
    }
    for col_letter, formula in f.items():
        c = ws[f"{col_letter}{R}"]
        c.value = formula
        c.border = BOX
        if col_letter != "X":
            c.number_format = WON
        else:
            c.alignment = CENTER

tot = last + 1
ws.cell(row=tot, column=1, value="합계").font = BOLD
for col in "IJKLMNOPQRSTUVW":
    c = ws[f"{col}{tot}"]
    c.value = f"=SUM({col}{first}:{col}{last})"
    c.number_format, c.font = WON, BOLD
for col in range(1, len(headers) + 1):
    ws.cell(row=tot, column=col).fill = TOTAL_FILL
    ws.cell(row=tot, column=col).border = BOX

ws.cell(row=tot + 2, column=1, value="이번 달 사장님 총 인건비").font = Font(bold=True, size=13)
big = ws.cell(row=tot + 2, column=5, value=f"=W{tot}")
big.number_format, big.font = WON, Font(bold=True, size=13, color="C0392B")
ws.cell(row=tot + 3, column=1, value="연간 환산(×12)").font = BOLD
y = ws.cell(row=tot + 3, column=5, value=f"=W{tot}*12")
y.number_format, y.font = WON, BOLD

dv_ins = DataValidation(type="list", formula1='"4대보험,3.3%,없음"', allow_blank=True)
dv_yn = DataValidation(type="list", formula1='"Y,N"', allow_blank=True)
ws.add_data_validation(dv_ins)
ws.add_data_validation(dv_yn)
dv_ins.add(f"G{first}:G{last}")
dv_yn.add(f"H{first}:H{last}")
ws.conditional_formatting.add(
    f"X{first}:X{last}",
    FormulaRule(formula=[f'LEFT(X{first},1)="⚠"'], font=Font(bold=True, color="C0392B"),
                fill=PatternFill("solid", fgColor="FDE2E1")),
)
ws.freeze_panes = ws[f"B{first}"]

# ---------------------------------------------------------------- 최저임금 인상 영향
imp = wb.create_sheet("최저임금 인상 영향")
imp["A1"] = "최저임금 인상(2026 → 2027) 직원 1명당 월 인건비 변화"
imp["A1"].font = Font(bold=True, size=14, color=NAVY)
imp["A2"] = "최저임금 시급으로 고용 시 (기본급 + 주휴수당 기준, 4대보험·가산수당 제외)"
cols = ["1주 근무시간", "2026년 월급여", "2027년 월급여", "월 증가액", "연 증가액"]
for i, h in enumerate(cols, start=1):
    c = imp.cell(row=4, column=i, value=h)
    c.fill, c.font, c.alignment, c.border = HEAD_FILL, WHITE_BOLD, CENTER, BOX
    imp.column_dimensions[c.column_letter].width = 16
for j, hours in enumerate([10, 14, 15, 20, 25, 30, 35, 40], start=5):
    imp.cell(row=j, column=1, value=hours).number_format = '0"시간"'
    for k, wage in ((2, "전년최저임금"), (3, "최저임금")):
        imp.cell(row=j, column=k, value=(
            f"=ROUND({wage}*A{j}*주수,0)+IF(A{j}>=15,ROUND({wage}*MIN(A{j},40)/40*8*주수,0),0)"))
    imp.cell(row=j, column=4, value=f"=C{j}-B{j}")
    imp.cell(row=j, column=5, value=f"=D{j}*12")
    for col in range(1, 6):
        c = imp.cell(row=j, column=col)
        c.border = BOX
        if col > 1:
            c.number_format = WON
imp["A14"] = "※ 주 15시간 이상부터 주휴수당이 발생해 14시간 → 15시간 구간에서 인건비가 크게 뜁니다."

wb.save(OUT)
print("saved", OUT)
