// Pinned to the verified intranetApi deskPayment implementation on 2026-12-26.
// The deploy check also compares the whole receipt validator with intranetApi.
export const campusRule=`  const branch = String(row.business || "").trim().replace(/관$/, "");
  const campus = ["반포", "반포2", "세곡", "압구정", "대치"].includes(branch) ? branch + "관" : "";`;
