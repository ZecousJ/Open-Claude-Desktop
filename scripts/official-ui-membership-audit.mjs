// Promotion messages and destinations in application code only. Locale catalogs
// also contain unused messages and are not evidence of a rendered purchase UI.
export const reviewedMembershipBuild = "18.35363.2-46c892d365";

function normalizeMessage(quoted) {
  return quoted
    .slice(1, -1)
    .replace(/\\u([a-f\d]{4})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    .replace(/\\(["'\\])/g, "$1")
    .replace(/\b(?:claude\.ai|Anthropic|Claudex)\b/g, "Claude");
}

function markers(source) {
  const found = new Map();
  const add = (text) => found.set(text, (found.get(text) ?? 0) + 1);
  const destinations = new Set();
  const destination = (m) => {
    const offset = m.index + m[0].indexOf(m[1] + m[2]);
    if (!destinations.has(offset)) add("destination " + m[2]);
    destinations.add(offset);
  };
  for (const m of source.matchAll(
    /(?:\bhref\s*:\s*|\b(?:push|replace|assign|openExternal)\(\s*|\bpath\s*:\s*)(["'`])((?:https?:\/\/(?:www\.)?(?:claude\.ai|claude\.com|anthropic\.com))?\/?(?:upgrade|downgrade|pricing|gift|offers|team-promo|create\/(?:team|enterprise))(?=[/?#"'&`])[^\n"'`]{0,400})\1/g,
  )) {
    destination(m);
  }
  for (const m of source.matchAll(
    /\bdefaultMessage\s*:\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g,
  )) {
    const text = normalizeMessage(m[1]);
    if (
      /\b(?:upgrade (?:to|for|your plan)|upgrade plan\b|upgrade$|(?:see|view|browse|compare|explore) (?:all |our )?plans\b|paid (?:Claude )?(?:plans?|subscription)\b|(?:start|claim) (?:your |a )?free trial\b|gift subscription\b)|(?:开通|升级|成为|加入)会员|升级(?:套餐|专业版|以获得)|浏览套餐|订阅\s*(?:Pro|Max|Ultra)/i.test(
        text,
      )
    ) {
      add("message " + text);
    }
  }
  for (const m of source.matchAll(
    /(?:(?<![=!<>])=(?!=)|[:?]|\breturn)\s*(["'`])((?:https?:\/\/(?:www\.)?(?:claude\.ai|claude\.com|anthropic\.com))?\/(?:upgrade|downgrade|pricing|gift|offers|team-promo)(?=[/?#"'&`])[^\n"'`]{0,400})\1/g,
  )) {
    destination(m);
  }
  for (const m of source.matchAll(
    /\{\s*defaultMessage\s*:\s*("(?:[^"\\\n]|\\.)*")\s*\}/g,
  )) {
    add("message without localization ID " + normalizeMessage(m[1]));
  }
  for (const m of source.matchAll(
    /\bid:\s*"([a-z0-9_]*(?:upsell|paywall|trial_ended_modal|free_limit_pro_offer)[a-z0-9_]*)"/g,
  )) {
    add("placement " + m[1]);
  }
  return found;
}

export function assertReviewedMembershipSurface(
  buildId,
  file,
  pinnedSource,
  candidateSource,
) {
  if (buildId !== reviewedMembershipBuild) {
    throw Error(
      `Review the membership entry points for official UI build ${buildId}.`,
    );
  }
  const candidate = markers(candidateSource);
  if (!candidate.size) return;
  const reviewed = markers(pinnedSource);
  for (const [marker, count] of candidate) {
    if (count > (reviewed.get(marker) ?? 0)) {
      throw Error(
        `Unreviewed host presentation in ${file}: ${marker}. Review the entry and verify its localized behavior for Claudex accounts.`,
      );
    }
  }
}
