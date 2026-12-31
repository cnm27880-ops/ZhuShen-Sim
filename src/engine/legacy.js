// 傳承：老小人退役進紀念碑，花積分和侵蝕結晶讓一位新人繼承他的一個詞條。純規則，不碰畫面。
// 數字在 CONFIG.legacy。接在原本的家系系統上：退役時照舊規則留下先人遺物、寫進《空間編年史》與一生大事記。
//   state.retirees    [{ id, name, rank, geneLock, runs, day, tagIds, heir: null | { name, tagId, day } }]
//   state.legacyCount 已經傳承過幾次（價錢照這個遞增）
//   s.legacyFrom      這個人繼承過誰的詞條（一人一次）；詞條同時記進 s.inheritedTags
// 退役不給任何全隊加成（英靈碑加成維持只算戰死與抹殺），所以不動原本的難度。

import { CONFIG } from "../data/config.js";
import { getTag } from "../data/tags.js";
import { emit, currentDay, getSamsarite, forgetRelations, checkGameOver } from "./core.js";
import { cancelWishesOf } from "./wishes.js";
import { cancelGodOf } from "./godEvents.js";
import { qualifiesForStele } from "./memorial.js";
import { leaveHeirloom, addChronicle } from "./lineage.js";
import { forfeitWallet } from "./wallet.js";
import { addLife } from "./life.js";
import { recordTagsOf } from "./collectionBook.js";
import { logText } from "./templates.js";

const L = () => CONFIG.legacy;

/** 這個人能不能退役；回傳 null（可以）或原因 */
export function retireBlock(state, s) {
  if (!s) return "找不到這個人";
  if (s.location !== "space") return "不在主神空間";
  if (state.squad?.captainId === s.id) return "小隊隊長不能退役";
  if (!qualifiesForStele(s)) return `基因鎖 ${CONFIG.stele.minGene} 階以上，或出征滿 ${CONFIG.stele.minRuns} 場才能退役`;
  if (state.samsarites.filter((x) => x.location !== "pod").length <= 1) return "這是最後一位輪迴者";
  return null;
}

/** 可以傳下去的詞條：天生帶的那些（死亡連鎖、入魔這類後天詞條不傳） */
const passableTags = (s) => (s.tags ?? []).filter((id) => getTag(id) && getTag(id).kind !== "acquired");

/** 退役：離開名冊、進紀念碑。私房錢歸公庫，符合條件的話照舊規則留下一件遺物 */
export function retire(state, id) {
  const s = getSamsarite(state, id);
  const why = retireBlock(state, s);
  if (why) return { ok: false, reason: why };
  recordTagsOf(state, s);
  const entry = { id: s.id, name: s.name, rank: s.rank, geneLock: s.geneLock ?? 0, runs: s.runs ?? 0, day: currentDay(state), tagIds: passableTags(s), heir: null };
  const vars = { A: s, runs: entry.runs, gene: entry.geneLock };
  const text = logText(state, "retire", vars);
  addLife(state, s, "retire", "卸下任務，名字刻上紀念碑。");
  leaveHeirloom(state, s, "heirloomRetire");
  forfeitWallet(state, s, 1);
  state.samsarites = state.samsarites.filter((x) => x.id !== s.id);
  forgetRelations(state, s.id);
  cancelWishesOf(state, s.id);
  cancelGodOf(state, s.id);
  const list = (state.retirees ??= []);
  list.push(entry);
  while (list.length > L().keep) {
    const used = list.findIndex((r) => r.heir); // 名單太長：先丟已經傳過的最舊一位
    list.splice(used >= 0 ? used : 0, 1);
  }
  emit(state, "social", text);
  addChronicle(state, "retire", text);
  checkGameOver(state);
  return { ok: true, entry };
}

/** 下一次傳承的價錢 */
export function legacyCost(state) {
  const n = state.legacyCount ?? 0;
  const c = L().cost;
  return { points: Math.round(c.points * c.pointsGrowth ** n), crystals: c.crystals + c.crystalsStep * n };
}

/** 還是新人（出征場數不多、沒繼承過）、人在主神空間 */
export const canInherit = (s) => !!s && s.location === "space" && !s.legacyFrom && (s.runs ?? 0) <= L().heirMaxRuns;

/** 目前名冊裡可以當繼承人的新人 */
export const legacyHeirs = (state) => state.samsarites.filter(canInherit);

/** 這位新人從這位前輩身上能拿到哪些詞條 */
export const passableTo = (retiree, heir) => (retiree.tagIds ?? []).filter((id) => getTag(id) && !(heir?.tags ?? []).includes(id));

/** 能不能傳；回傳 null（可以）或原因 */
export function inheritBlock(state, retireeId, heirId, tagId) {
  const r = (state.retirees ?? []).find((x) => x.id === retireeId);
  const s = getSamsarite(state, heirId);
  if (!r) return "紀念碑上沒有這個人";
  if (r.heir) return "他的詞條已經傳給別人了";
  if (!s || s.location !== "space") return "繼承人不在主神空間";
  if (s.legacyFrom) return "一個人只能繼承一次";
  if ((s.runs ?? 0) > L().heirMaxRuns) return `只有出征 ${L().heirMaxRuns} 場以內的新人能繼承`;
  if (!passableTo(r, s).includes(tagId)) return "這個詞條不能傳給他";
  const cost = legacyCost(state);
  if (state.points < cost.points) return `需要 ${cost.points} 積分`;
  if ((state.erosionCrystals ?? 0) < cost.crystals) return `需要 ${cost.crystals} 顆侵蝕結晶`;
  return null;
}

/** 傳承：扣費、新人得到詞條。靈魂核心只能有一個，所以傳靈魂核心會換掉原本那個 */
export function inherit(state, retireeId, heirId, tagId) {
  const why = inheritBlock(state, retireeId, heirId, tagId);
  if (why) return { ok: false, reason: why };
  const r = state.retirees.find((x) => x.id === retireeId);
  const s = getSamsarite(state, heirId);
  const tag = getTag(tagId);
  const cost = legacyCost(state);
  state.points -= cost.points;
  state.totalSpent += cost.points;
  state.erosionCrystals -= cost.crystals;
  const replaced = tag.kind === "soul" ? (s.tags ?? []).find((id) => getTag(id)?.kind === "soul") ?? null : null;
  s.tags = [...(s.tags ?? []).filter((id) => id !== replaced), tagId];
  s.inheritedTags = [...new Set([...(s.inheritedTags ?? []).filter((id) => id !== replaced), tagId])];
  s.legacyFrom = r.name;
  r.heir = { name: s.name, tagId, day: currentDay(state) };
  state.legacyCount = (state.legacyCount ?? 0) + 1;
  recordTagsOf(state, s);
  const text = logText(state, "inherit", { A: s, from: r.name, tag: tag.name });
  addLife(state, s, "legacy", `繼承了前輩「${r.name}」的【${tag.name}】。`);
  emit(state, "social", text, { samsariteId: s.id });
  addChronicle(state, "retire", text);
  return { ok: true, tag, replaced: replaced ? getTag(replaced) : null, cost };
}
