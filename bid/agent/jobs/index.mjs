// 작업 종류 → 처리기. 처리기는 ctx 를 받고 { result, result_key?, cost_usd? } 를 돌려준다.
// 실패는 JobError(retryable) 로 던진다. 취소는 CancelError.
import { backfillG2b } from "./backfill.mjs";
import { fetchAttachments, extractText } from "./attachments.mjs";
import { collectAgency } from "./agency.mjs";
import { collectBidders } from "./bidders.mjs";
import { computeStats } from "./stats.mjs";
import { aiProposal } from "./proposal.mjs";
import { aiSummary } from "./summary.mjs";

export const HANDLERS = Object.freeze({
  backfill_g2b: backfillG2b,
  fetch_attachments: (ctx) => fetchAttachments(ctx),
  extract_text: extractText,
  collect_agency: collectAgency,
  collect_bidders: collectBidders,
  compute_stats: computeStats,
  ai_proposal: aiProposal,
  ai_summary: aiSummary,
});

export const JOB_TYPES = Object.keys(HANDLERS);
