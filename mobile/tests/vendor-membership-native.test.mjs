import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const vendorCheckout = /https?:\/\/(?:www\.)?(?:claude\.ai|claude\.com|anthropic\.com)\/(?:upgrade|pricing|subscribe|gift|team-promo|offers)(?=[/?#"\s]|$)/i;
const membershipCopy = /\b(?:upgrade (?:your plan|to (?:claude[x]? )?(?:pro|max|team|enterprise))|subscribe to (?:claude[x]? )?(?:pro|max)|gift subscription)\b|升级会员|开通会员|升级套餐|浏览套餐/i;
for (const [platform, directory, extension] of [
  ["Android", "android/app/src/main", /\.(?:kt|xml)$/],
  ["iOS", "ios/Claudex", /\.(?:swift|strings|xcstrings)$/],
]) {
  test(`${platform} native UI contains no vendor membership actions`, () => {
    const dir = path.join(root, directory);
    const files = fs.readdirSync(dir, { recursive: true }).filter(file => extension.test(file));
    assert.ok(files.length);
    for (const file of files) {
      const source = fs.readFileSync(path.join(dir, file), "utf8");
      assert.doesNotMatch(source, vendorCheckout, file);
      assert.doesNotMatch(source, membershipCopy, file);
    }
  });
}
