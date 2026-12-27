import assert from "node:assert/strict";
import test from "node:test";
import { takesEmail } from "../mail/domains.ts";
import { decodeFile, findEmail, readCells, readList } from "../import.ts";

test("quotes, commas inside quotes, and files that use ; or tabs", () => {
  assert.deepEqual(readCells('a,"b, c","d ""e"""\r\n1,2,3'), [["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  assert.deepEqual(readCells("a;b\n1;2,5"), [["a", "b"], ["1", "2,5"]]);
  assert.deepEqual(readCells("\uFEFFa\tb\n\n1\t2\n"), [["a", "b"], ["1", "2"]]);
});

test("a Mailchimp file: finds the columns, takes the first name", () => {
  const r = readList('Email Address,First Name,Last Name,City\nSAM@X.test,Sam,Lee,"Sydney, NSW"\njo@x.test,,,');
  assert.deepEqual(r.rows, [{ email: "sam@x.test", name: "Sam", city: "Sydney, NSW" }, { email: "jo@x.test", name: "", city: "" }]);
});

test("one name column keeps only the first name", () => {
  assert.equal(readList("Name,Email\nSam Lee,sam@x.test").rows[0].name, "Sam");
  assert.equal(readList("First name,Email\nMary Jane,mj@x.test").rows[0].name, "Mary Jane");
});

test("people the file says have left are never brought back", () => {
  const status = readList("email,status\na@x.test,Subscribed\nb@x.test,unsubscribed\nc@x.test,cleaned\nd@x.test,bounced");
  assert.deepEqual([status.rows.length, status.left], [1, 3]);
  const ours = readList('"Email","First name","Subscribed"\n"a@x.test","A","Yes"\n"b@x.test","B","No (unsubscribed)"');
  assert.deepEqual([ours.rows.length, ours.left], [1, 1]);
  const own = readList("Email,Unsubscribed\na@x.test,\nb@x.test,2026-01-02\nc@x.test,No");
  assert.deepEqual([own.rows.map((r) => r.email), own.left], [["a@x.test", "c@x.test"], 1]);
});

test("doubles and broken addresses are taken out and counted", () => {
  const r = readList("email\na@x.test\nA@X.test\nnot an address\nb@x\nc@@x.test\nd..e@x.test\nsam@x.test.");
  assert.deepEqual([r.rows.length, r.doubles, r.broken.length], [1, 1, 5]);
});

test("a plain list with no headings, or pasted from an email app", () => {
  assert.equal(readList("a@x.test\nb@x.test").rows.length, 2);
  assert.deepEqual(readList("Sam Lee <Sam@x.test>\nmailto:jo@x.test").rows.map((r) => r.email), ["sam@x.test", "jo@x.test"]);
  assert.equal(readList("Contact,Phone\na@x.test,1\nb@x.test,2").rows.length, 2);
  assert.deepEqual(readList("  \n"), { rows: [], doubles: 0, broken: [], left: 0 });
});

test("Excel's own files are spotted, and old text files still read", () => {
  assert.equal(decodeFile(new Uint8Array([0x50, 0x4b, 3, 4])), null);
  assert.equal(decodeFile(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9])), "José");
  assert.equal(decodeFile(new TextEncoder().encode("José")), "José");
});

test("only a clear no from the lookup drops an address", async () => {
  const says = (mx: string[] | string, a: string[] | string = []) => {
    const answer = (v: string[] | string) => (typeof v === "string" ? Promise.reject(Object.assign(new Error(v), { code: v })) : Promise.resolve(v));
    return { resolveMx: () => answer(mx).then((v) => v.map((exchange) => ({ exchange, priority: 1 }))), resolve4: () => answer(a) } as unknown as Parameters<typeof takesEmail>[1];
  };
  assert.equal(await takesEmail("x.test", says(["mail.x.test"])), true);
  assert.equal(await takesEmail("x.test", says([""])), false);
  assert.equal(await takesEmail("x.test", says("ENOTFOUND")), false);
  assert.equal(await takesEmail("x.test", says("ENODATA", ["1.2.3.4"])), true);
  assert.equal(await takesEmail("x.test", says("ENODATA", "ENODATA")), false);
  assert.equal(await takesEmail("x.test", says("ECONNREFUSED")), true);
});

test("finds the one address in a pasted chat message", () => {
  assert.equal(findEmail("Sam@Example.com"), "sam@example.com");
  assert.equal(findEmail("yeah it's sam.lee+gigs@example.com.au!! thanks"), "sam.lee+gigs@example.com.au");
  assert.equal(findEmail("Sam <sam@example.com>, sam@example.com."), "sam@example.com");
  for (const no of ["", "sam at example.com", "@samlee", "sam@example", "sam..lee@example.com", "sam@example.com or jo@example.com"]) assert.equal(findEmail(no), null, no);
});
