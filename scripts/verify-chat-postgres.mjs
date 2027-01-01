// Node 24. Run only on a disposable local Postgres cluster. Creates isolated
// databases with random names, removed after each case.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir, mkdir, mkdtemp, stat, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "";
if (process.env.NEXT_PUBLIC_SITE_ENV !== "test" ||
    !/^postgres:\/\/postgres@127\.0\.0\.1:\d+\/ycn_chat_a_test$/.test(url) ||
    ["RESEND_API_KEY", "LEAD_DESTINATION_EMAIL", "UPSTASH_REDIS_REST_URL",
      "UPSTASH_REDIS_REST_TOKEN", "SENTRY_DSN", "RATE_LIMIT_HASH_SECRET"].some(k => process.env[k])) {
  throw new Error("Requires isolated test mode and a local disposable database");
}

const folder = "lib/db/migrations";
const migration = await readFile(join(folder, "0006_guided_chat.sql"), "utf8");
const bootstrap = await readFile(join(folder, "STAGING_BOOTSTRAP_ALL.sql"), "utf8");
const options = { max: 1, prepare: false, onnotice: () => {} };
const phone = "9876543210";
const canonical = "+91" + phone;

async function disposable(t) {
  const admin = postgres(url, options);
  const name = "chat_test_" + randomUUID().replaceAll("-", "");
  try {
    const [target] = await admin`SELECT current_database() AS db`;
    assert.equal(target.db, "ycn_chat_a_test");
    await admin`CREATE DATABASE ${admin(name)}`;
  } finally {
    await admin.end();
  }
  const connection = url.replace("ycn_chat_a_test", name);
  const sql = postgres(connection, options);
  t.after(async () => {
    await sql.end();
    // Only the fresh database created above. A concurrency test may still hold a client.
    assert.match(name, /^chat_test_[a-f0-9]{32}$/);
    const cleanup = postgres(url, options);
    try {
      await cleanup`DROP DATABASE ${cleanup(name)} WITH (FORCE)`;
    } finally {
      await cleanup.end();
    }
  });
  function cli(file, args, input = "", success = true) {
    const result = spawnSync(process.execPath, ["scripts/" + file + ".ts", ...args], {
      input, encoding: "utf8", timeout: 15000,
      env: { ...process.env, DATABASE_URL: connection },
    });
    assert.equal(result.signal, null);
    for (const value of [phone, "synthetic@example.invalid", "Private Test", "a".repeat(64)]) {
      assert.ok(!(result.stdout + result.stderr).includes(value), "private value leaked");
    }
    assert.equal(result.status === 0, success, file + ": " + result.stderr);
    return result.stdout;
  }
  return { sql, cli, connection };
}

async function seeded(t) {
  const fixture = await disposable(t);
  const { sql } = fixture;
  await sql.unsafe(bootstrap);
  await sql`INSERT INTO privacy_notice_versions
    (notice_version_id,notice_type,default_enquiry_basis_code,covers_enquiry_processing,
      content_snapshot,content_sha256)
    VALUES ('test-chat','enquiry','voluntary_provision',true,'synthetic',repeat('1',64))`;
  return fixture;
}

function lead(id, changes = {}) {
  return {
    lead_id: id, name: "Private Test", enquiry_kind: "chat", message: "=1+2",
    phone: canonical, chat_namespace: "test", chat_notice_id: "test-chat",
    chat_step: "business", chat_revision: 0, chat_token_hash: "a".repeat(64),
    chat_token_expires_at: new Date(Date.now() + 1800000), ...changes,
  };
}

test("0006 mirrors, empty bootstrap and reapplication", async t => {
  assert.equal(await readFile("db/production/0006_guided_chat.sql", "utf8"), migration);
  assert.ok(bootstrap.endsWith(migration));
  const { sql } = await disposable(t);
  await sql.unsafe(bootstrap);
  await sql.unsafe(migration);
  assert.equal((await sql`SELECT 1 FROM leads`).length, 0);
  assert.equal((await sql`SELECT 1 FROM privacy_notice_versions`).length, 0);
  await sql`ALTER TABLE leads DROP CONSTRAINT leads_chat_progress_check`;
  await assert.rejects(sql.unsafe(migration), /Unexpected 0006 constraint/);
});

test("populated 0001–0005 upgrade preserves legacy, contact and brief", async t => {
  const { sql } = await disposable(t);
  await sql.unsafe(bootstrap.slice(0, bootstrap.indexOf("-- Defensive additive")));
  await sql`INSERT INTO leads (lead_id,name,email,message) VALUES ('original','Test','a@example.invalid','legacy')`;
  for (const file of (await readdir(folder)).filter(f => /^000[1-5]_/.test(f)).sort()) {
    await sql.unsafe(await readFile(join(folder, file), "utf8"));
  }
  await sql`INSERT INTO leads (lead_id,name,email,enquiry_kind,topic,message)
    VALUES ('form','Test','a@example.invalid','contact','website_project','contact message')`;
  await sql`INSERT INTO leads (lead_id,name,email,enquiry_kind,business_type,service,pages,
    content_readiness,budget_range,timeline) VALUES
    ('brief','Test','a@example.invalid','brief','shop','web','few','ready','low','soon')`;
  const before = await sql`SELECT * FROM leads ORDER BY id`;
  await sql.unsafe(migration);
  await sql.unsafe(migration);
  const after = await sql`SELECT * FROM leads ORDER BY id`;
  assert.equal(after.length, 3);
  before.forEach((row, i) => {
    for (const [key, value] of Object.entries(row)) assert.deepEqual(after[i][key], value);
  });
  for (const id of ["original","form","brief"]) {
    await assert.rejects(sql`UPDATE leads SET email=NULL WHERE lead_id=${id}`, {code:"23514"});
    await assert.rejects(sql`UPDATE leads SET phone=${canonical} WHERE lead_id=${id}`, {code:"23514"});
  }
});

test("conflicting prior check aborts and rolls back new columns", async t => {
  const { sql } = await disposable(t);
  await sql.unsafe(bootstrap.slice(0, -migration.length));
  await sql`ALTER TABLE leads DROP CONSTRAINT leads_enquiry_kind_check`;
  await sql`ALTER TABLE leads ADD CONSTRAINT leads_enquiry_kind_check CHECK (true)`;
  // Keep failed multi-statement transactions on one reserved connection.
  const conn = await sql.reserve();
  try {
    await assert.rejects(conn.unsafe(migration), /Unexpected prior constraint/);
    await conn`ROLLBACK`;
    assert.equal((await conn`SELECT 1 FROM pg_attribute WHERE attrelid='leads'::regclass AND attname='phone'`).length, 0);
  } finally { conn.release(); }
});

test("reject invalid chat states, channel misuse and duplicate token", async t => {
  const { sql } = await seeded(t);
  const invalid = [
    {phone:null}, {phone:"+915123456789"}, {phone}, {phone:"+911234"},
    {chat_namespace:null}, {chat_notice_id:null}, {chat_revision:null}, {chat_step:null},
    {name:" "}, {message:"\t"}, {message:"x".repeat(1001)}, {note:"early"},
    {chat_token_hash:"raw"}, {chat_token_expires_at:null}, {chat_token_hash:null},
    {chat_completion_status:"sent"}, {chat_reply_method:"sms"}, {email:"a@example.invalid"},
    {chat_step:"method", chat_revision:1, business_type:" "},
    {chat_step:"method", chat_revision:1, business_type:"x".repeat(161)},
  ];
  for (const fields of invalid) {
    await assert.rejects(sql`INSERT INTO leads ${sql(lead("invalid", fields))}`, {code:"23514"});
  }
  await sql`INSERT INTO leads ${sql(lead("one"))}`;
  await assert.rejects(sql`INSERT INTO leads ${sql(lead("two"))}`, {code:"23505"});
  await assert.rejects(sql`DELETE FROM privacy_notice_versions`, {code:"23503"});
  for (const channel of ["phone","whatsapp"]) {
    const grant = {
      event_id:channel, lead_id:"one", purpose_code:"enquiry_processing", event_action:"granted",
      processing_basis_code:"consent", notice_version_id:"test-chat", outreach_channel:channel,
      occurred_at:new Date(), source_channel:"chat", form_revision:"guided-chat-v1",
    };
    await sql`INSERT INTO lead_consent_events ${sql(grant)}`;
    for (const fields of [{purpose_code:"product_updates"}, {source_channel:"contact"}, {outreach_channel:"sms"}]) {
      await assert.rejects(sql`INSERT INTO lead_consent_events ${sql({...grant,...fields,event_id:"bad"})}`, {code:"23514"});
    }
  }
});

test("both completion paths and independent alert state constraints", async t => {
  const { sql, connection } = await seeded(t);
  await sql`INSERT INTO leads ${sql(lead("flow"))}`;
  await sql`UPDATE leads SET chat_step='method',chat_revision=1,business_type='Shop'`;
  await sql`UPDATE leads SET chat_step='email',chat_revision=2,chat_reply_method='email'`;
  for (const bad of [null, "invalid", "x@x", "a".repeat(255)+"@example.invalid"]) {
    await assert.rejects(sql`UPDATE leads SET chat_step='more',chat_revision=3,email=${bad}`, {code:"23514"});
  }
  await sql`UPDATE leads SET chat_step='more',chat_revision=3,email='synthetic@example.invalid'`;
  await assert.rejects(sql`UPDATE leads SET chat_step='complete',chat_revision=4`, {code:"23514"});
  await sql`UPDATE leads SET chat_step='complete',chat_revision=4,chat_completed_at=now(),chat_completion_status='pending'`;
  await assert.rejects(sql`UPDATE leads SET chat_completion_status='sent'`, {code:"23514"});
  const second = postgres(connection, options);
  t.after(() => second.end());
  const results = await Promise.all([sql, second].map(client => client`UPDATE leads SET
    chat_completion_status='sending',chat_completion_attempted_at=clock_timestamp()
    WHERE chat_completion_status='pending' RETURNING lead_id`));
  assert.equal(results.flat().length, 1);
  await sql`UPDATE leads SET chat_completion_status='unknown'`;
  for (const method of ["phone","whatsapp"]) {
    const data = lead(method, {chat_step:"more",chat_revision:2,chat_reply_method:method,
      business_type:"Clinic",chat_token_hash:(method==="phone"?"b":"c").repeat(64)});
    await sql`INSERT INTO leads ${sql(data)}`;
    await sql`UPDATE leads SET chat_step='complete',chat_revision=3,chat_completed_at=now(),
      chat_completion_status='pending' WHERE lead_id=${method}`;
  }
  await sql.unsafe(migration);
});

test("private recovery, export, guarded erasure and shared numbers", async t => {
  const { sql, cli } = await seeded(t);
  await sql`INSERT INTO leads ${sql(lead("first", {notification_status:"sent"}))}`;
  await sql`INSERT INTO leads ${sql(lead("second", {chat_step:"complete",chat_revision:4,
    chat_reply_method:"email",email:"synthetic@example.invalid",business_type:"Shop",
    chat_token_hash:"b".repeat(64),chat_completion_status:"unknown",
    chat_completed_at:new Date(),chat_completion_attempted_at:new Date()}))}`;
  await sql`INSERT INTO lead_consent_events
    (event_id,lead_id,purpose_code,event_action,processing_basis_code,notice_version_id,
      outreach_channel,occurred_at,source_channel,form_revision)
    VALUES ('e','first','enquiry_processing','granted','consent','test-chat','phone',now(),'chat','guided-chat-v1')`;
  await sql`INSERT INTO lead_submission_receipts
    (idempotency_key,environment_namespace,lead_id,payload_digest,enquiry_notice_version_id)
    VALUES ('receipt','test','first',repeat('0',64),'test-chat')`;
  await sql`INSERT INTO lead_submission_claims
    (environment_namespace,fingerprint_hmac,lead_id,expires_at,notice_version_id)
    VALUES ('test',repeat('0',64),'first',now(),'test-chat')`;
  const listed = cli("recover-leads", ["--list-chats"]);
  assert.match(listed, /unknown/);
  assert.match(listed, /first/);
  assert.match(cli("recover-leads", ["--phone-stdin"], canonical), /"total":2/);
  assert.match(cli("recover-leads", ["--email-stdin"], "synthetic@example.invalid"), /"total":1/);
  cli("recover-leads", ["--delete-email","synthetic@example.invalid"], "", false);
  const host = "--confirm=127.0.0.1";
  const dir = await mkdtemp(join(tmpdir(), "chat-export-"));
  const args = [dir,host,"--encrypted-offline"];
  cli("export-chat", args.slice(0,2), "", false);
  assert.match(cli("export-chat", args), /count: 2/);
  const [file] = await readdir(dir);
  const target = join(dir,file);
  const csv = await readFile(target, "utf8");
  assert.equal((await stat(target)).mode & 0o777, 0o600);
  assert.ok(csv.includes("'"+canonical) && csv.includes("'=1+2"));
  assert.ok(!csv.includes("b".repeat(64)) && !csv.includes("token"));
  await unlink(target);
  await rmdir(dir);

  const ref = "--lead-id=first";
  const erase = ["--phone-stdin",ref,host,"--expect-count=1"];
  assert.match(cli("delete-enquiry", ["--phone-stdin",ref], phone), /DRY RUN.*leads=1/);
  cli("delete-enquiry", erase, "6876543210", false);
  cli("delete-enquiry", [ref,host], "", false);
  cli("delete-enquiry", erase.slice(0,3), phone, false);
  cli("delete-enquiry", ["--phone-stdin","--lead-id=second",host,"--expect-count=1"], phone, false);
  assert.match(cli("delete-enquiry", erase, phone), /DELETED IN TRANSACTION.*leads=1/);
  for (const table of ["leads","lead_consent_events","lead_submission_receipts","lead_submission_claims"]) {
    assert.equal((await sql`SELECT 1 FROM ${sql(table)} WHERE lead_id='first'`).length, 0);
  }
  assert.equal((await sql`SELECT 1 FROM leads WHERE lead_id='second'`).length, 1);
});

test("chat operator safeguards: destination overrides, dry-run warnings and sync folders", async t => {
  const { sql, connection, cli } = await seeded(t);
  await sql`INSERT INTO leads ${sql(lead("pending-review", {
    notification_status: "unknown", created_at: new Date("2020-01-01T00:00:00Z"),
  }))}`;
  function run(file, args, suffix = "") {
    const result = spawnSync(process.execPath, ["scripts/" + file + ".ts", ...args], {
      encoding: "utf8", timeout: 15000, env: { ...process.env, DATABASE_URL: connection + suffix },
    });
    assert.equal(result.signal, null);
    assert.ok(!(result.stdout + result.stderr).includes(phone));
    return result;
  }
  for (const key of ["host", "hostaddr", "HOST", "%68ost"]) {
    const lookup = run("recover-leads", ["--list-chats"], "?" + key + "=127.0.0.1");
    assert.equal(lookup.status, 1);
    assert.match(lookup.stderr, /RECOVERY_TOOL_FAILURE/);
  }
  for (const args of [["--lead-id=pending-review"], ["--retention", "--months=1"]]) {
    const dry = run("delete-enquiry", args);
    assert.equal(dry.status, 0);
    assert.match(dry.stderr, /Resolve outstanding chat dispatch/);
    assert.match(dry.stdout, /DRY RUN.*leads=1/);
  }
  const base = await mkdtemp(join(tmpdir(), "chat-folders-"));
  for (const folder of ["iCloud", "iCloud Drive", "Documents", "Nextcloud", "Syncthing"]) {
    const directory = join(base, folder);
    await mkdir(directory, { mode: 0o700 });
    cli("export-chat", [directory, "--confirm=127.0.0.1", "--encrypted-offline"], "", false);
    assert.deepEqual(await readdir(directory), []);
    await rmdir(directory);
  }
  await rmdir(base);
});
