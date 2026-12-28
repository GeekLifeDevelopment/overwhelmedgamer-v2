import assert from "node:assert/strict";
import test from "node:test";
import { validateContact } from "../src/lib/gamePlatform.js";
import checkContactPlatform from "../netlify/edge-functions/check-contact-platform.js";
import forwarder from "../netlify/functions/forward-game-submissions.mjs";

const question = { reason: "General question" };
const review = { reason: "Review request" };
const issues = fields => Object.values(validateContact(fields).errors).filter(Boolean);

test("game requests need a real platform, even if the reason changes", () => {
  for (const reason of ["Review request", "Homebrew game submission", "Indie game submission", "Livestream coverage"]) {
    for (const platform of [undefined, "", "  ", "\u200B", "-", "N/A", "none"]) {
      assert.ok(validateContact({reason, platform}).errors.platform, reason + " " + platform);
    }
  }
  assert.ok(validateContact({...question, game_title: "Homebrew Adventure"}).errors.platform);
  assert.ok(validateContact({...question, message: "Please review my game!"}).errors.platform);
});

test("handhelds, homebrew and desktop systems are welcome", () => {
  for (const platform of ["GB", "Game Boy", "Gameboy Color", "GBC", "GBA", "Nintendo DS", "3DS", "Switch 2", "PSP", "PS Vita", "Steam Deck", "Game Gear", "Atari Lynx", "Playdate", "NES", "PC, Mac, Linux", "PICO-8"]) {
    assert.deepEqual(issues({...review, platform}), [], platform);
  }
  assert.deepEqual(issues({...review, platform: "Game Boy", message: "My game is a Game Boy ROM. You can also use an emulator on Android."}), []);
  assert.equal(validateContact({...review, platform: "  ", message: "You can use a Game Boy emulator on Android."}).errors.message, "");
  assert.deepEqual(issues({...review, platform: "Steam", game_title: "Mobile Suit Gundam", message: "Please review Mobile Suit Gundam. My phone number is in the press kit."}), []);
});

test("block phone platforms, misspellings and mixed lists under every reason", () => {
  for (const platform of ["iPhone", "iOS", "iPadOS", "iOS 17", "i-phone", "Android", "Andriod", "Andreoid", "i OS", "Google Play", "App Store", "mobile", "tablet", "PC / ANDROID", "iOS, Switch", "Android14", "iPhone15", "ｉＯＳ"]) {
    for (const base of [review, question]) {
      assert.match(validateContact({...base, platform}).errors.platform, /Sorry/, platform);
    }
  }
});

test("mobile pitches and store links cannot move to a different category", () => {
  for (const message of [
    "Please review my iPhone game.", "Check out our new Android game!", "Here’s an iPhone game for you.",
    "I have an iOS game I'd love to share.", "Review request for an Android game",
    "My game is available now on Google Play.", "We made an iPad game.", "New iOS game for review!",
    "Would you review my app for Android?", "https://apps.apple.com/us/app/foo/id123",
    "Get it at https://play.google.com/store/apps/details?id=sample",
  ]) {
    assert.match(validateContact({...question, message, platform: "PC"}).errors.message, /Sorry/, message);
  }
  for (const website of ["https://play.google.com/store/apps/details?id=sample", "https://apps.apple.com/app/id123", "https://testflight.apple.com/join/abc"]) {
    assert.match(validateContact({...question, website}).errors.website, /Sorry/);
  }
});

test("ordinary questions and podcast requests can mention a phone", () => {
  assert.deepEqual(issues({...question, platform: "SNES", game_title: "Homebrew Adventure", message: "The podcast won’t play on my iPhone."}), []);
  for (const reason of ["Podcast guest / interview", "Sponsorship / partnership", "General question", "Other"]) {
    for (const message of ["Your podcast won’t play on my iPhone.", "Which emulator do you use on Android?", "Can I watch your streams on mobile?", "My phone won't load your site.", "Do you cover iPhone games?"]) {
      assert.deepEqual(issues({ reason, message, website: "https://podcasts.apple.com/us/podcast/example" }), [], message);
    }
  }
});

test("the edge rejects invalid posts and leaves allowed bodies untouched", async () => {
  const post = body => new Request("https://example.test/thanks", { method: "POST", body });
  const form = { "form-name": "contact", ...review };
  const allowed = post(new URLSearchParams({...form, platform: "Game Boy", "bot-field": ""}));
  assert.equal(await checkContactPlatform(allowed), undefined);
  assert.equal((await allowed.formData()).get("platform"), "Game Boy");
  assert.equal(await checkContactPlatform(post(new URLSearchParams({"form-name": "unrelated"}))), undefined);
  for (const fields of [form, {...form, platform: "Android"}, {...form, ...question, message: "Check out my iOS game."}]) {
    const rejected = await checkContactPlatform(post(new URLSearchParams(fields)));
    assert.equal(rejected.status, 422);
  }
  const multipart = new FormData();
  for (const [key, value] of Object.entries({...form, platform: "iPhone"})) multipart.append(key, value);
  assert.equal((await checkContactPlatform(post(multipart))).status, 422);
  multipart.append("platform", "PC");
  assert.equal((await checkContactPlatform(post(multipart))).status, 400);
});

test("verified invalid submissions do not enter the Hub", async t => {
  const previous = process.env.OG_GAME_INTAKE_SHARED_SECRET;
  process.env.OG_GAME_INTAKE_SHARED_SECRET = "x".repeat(32);
  t.after(() => {
    if (previous === undefined) delete process.env.OG_GAME_INTAKE_SHARED_SECRET;
    else process.env.OG_GAME_INTAKE_SHARED_SECRET = previous;
  });
  const send = t.mock.method(globalThis, "fetch", async () => new Response());
  for (const data of [review, {...review, platform: "Android"}, {...question, platform: "PC"}]) {
    await forwarder.formSubmitted({data});
  }
  assert.equal(send.mock.callCount(), 0);
  await forwarder.formSubmitted({data: {...review, platform: "Game Boy"}});
  assert.equal(send.mock.callCount(), 1);
});
