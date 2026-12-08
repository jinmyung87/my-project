-- [WS1] 데이터·수집기. schema.sql 의 [WS1] 구역과 같아야 한다 (test/unit/schema.test.mjs). 적용: npm run db:remote
-- 1) 보관 기간 정리(매시)가 bids·prespecs 를 처음부터 끝까지 읽지 않게 하는 색인
CREATE INDEX IF NOT EXISTS idx_bids_rawclse ON bids(clse_dt) WHERE raw IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_prespecs_rcpt ON prespecs(rcpt_dt);

-- 2) 한 번만: 이미 저장된 공고 원문(raw)에서 개인 정보(담당자 이름·이메일, 집행관 등)를 지우고
--    상세 페이지·참가자격 판별에 쓰는 값만 남긴다 (src/collect/normalize.js 의 RAW_KEEP 과 같은 목록).
--    json_patch('{}', …) 는 값이 없는(null) 키를 빼 준다. 이미 줄인 행에 다시 실행해도 결과가 같다.
UPDATE bids SET raw = json_patch('{}', json_object('bidQlfctRgstDt', json_extract(raw, '$.bidQlfctRgstDt'),
    'bidBeginDt', json_extract(raw, '$.bidBeginDt'),
    'ntceInsttOfclTelNo', json_extract(raw, '$.ntceInsttOfclTelNo'),
    'ntceInsttCd', json_extract(raw, '$.ntceInsttCd'),
    'dminsttCd', json_extract(raw, '$.dminsttCd'),
    'ntceKindNm', json_extract(raw, '$.ntceKindNm'),
    'chgNtceRsn', json_extract(raw, '$.chgNtceRsn'),
    'indstrytyLmtYn', json_extract(raw, '$.indstrytyLmtYn'),
    'bidPrtcptLmtYn', json_extract(raw, '$.bidPrtcptLmtYn'),
    'prdctClsfcLmtYn', json_extract(raw, '$.prdctClsfcLmtYn'),
    'mnfctYn', json_extract(raw, '$.mnfctYn'),
    'dsgntCmptYn', json_extract(raw, '$.dsgntCmptYn'),
    'arsltCmptYn', json_extract(raw, '$.arsltCmptYn'),
    'pqEvalYn', json_extract(raw, '$.pqEvalYn'),
    'tpEvalYn', json_extract(raw, '$.tpEvalYn'),
    'rgnLmtBidLocplcJdgmBssNm', json_extract(raw, '$.rgnLmtBidLocplcJdgmBssNm'),
    'cmmnSpldmdCorpRgnLmtYn', json_extract(raw, '$.cmmnSpldmdCorpRgnLmtYn'),
    'rgnDutyJntcontrctYn', json_extract(raw, '$.rgnDutyJntcontrctYn'),
    'rgnDutyJntcontrctRt', json_extract(raw, '$.rgnDutyJntcontrctRt'),
    'jntcontrctDutyRgnNm1', json_extract(raw, '$.jntcontrctDutyRgnNm1'),
    'jntcontrctDutyRgnNm2', json_extract(raw, '$.jntcontrctDutyRgnNm2'),
    'jntcontrctDutyRgnNm3', json_extract(raw, '$.jntcontrctDutyRgnNm3'),
    'cnstrtsiteRgnNm', json_extract(raw, '$.cnstrtsiteRgnNm'),
    'mainCnsttyNm', json_extract(raw, '$.mainCnsttyNm'),
    'techAbltEvlRt', json_extract(raw, '$.techAbltEvlRt'),
    'bidPrceEvlRt', json_extract(raw, '$.bidPrceEvlRt'),
    'rbidPermsnYn', json_extract(raw, '$.rbidPermsnYn'),
    'rbidOpengDt', json_extract(raw, '$.rbidOpengDt'),
    'reNtceYn', json_extract(raw, '$.reNtceYn'),
    'befBidBbancNo', json_extract(raw, '$.befBidBbancNo'),
    'bfSpecRgstNo', json_extract(raw, '$.bfSpecRgstNo'),
    'orderPlanUntyNo', json_extract(raw, '$.orderPlanUntyNo'),
    'pubPrcrmntLrgClsfcNm', json_extract(raw, '$.pubPrcrmntLrgClsfcNm'),
    'pubPrcrmntMidClsfcNm', json_extract(raw, '$.pubPrcrmntMidClsfcNm'),
    'pubPrcrmntClsfcNo', json_extract(raw, '$.pubPrcrmntClsfcNo'),
    'srvceDivNm', json_extract(raw, '$.srvceDivNm'),
    'bidMethdNm', json_extract(raw, '$.bidMethdNm'),
    'opengPlce', json_extract(raw, '$.opengPlce'),
    'sucsfbidMthdNm', json_extract(raw, '$.sucsfbidMthdNm')))
WHERE raw IS NOT NULL AND json_valid(raw);
