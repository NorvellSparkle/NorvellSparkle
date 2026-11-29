import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import handler from "../netlify/functions/contact.mjs";

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.RESEND_API_KEY;
const originalFrom = process.env.RESEND_FROM_EMAIL;

const makeRequest = (body, method = "POST") => new Request("https://example.test/.netlify/functions/contact", {
    method,
    headers: { "Content-Type": "application/json" },
    body: method === "POST" ? JSON.stringify(body) : undefined
});

const validEnquiry = {
    name: "Sam Customer",
    phone: "+44 7917 491830",
    email: "sam@example.test",
    subject: "Home cleaning",
    message: "I would like to ask about cleaning my home."
};

beforeEach(() => {
    process.env.RESEND_API_KEY = "test-api-key";
    process.env.RESEND_FROM_EMAIL = "contact@example.test";
});

afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalApiKey;
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = originalFrom;
});

test("sends contact details and confirms only after email acceptance", async () => {
    let emailRequest;
    globalThis.fetch = async (url, options) => {
        emailRequest = { url, options };
        return new Response("{}", { status: 200 });
    };

    const response = await handler(makeRequest(validEnquiry));
    const result = await response.json();
    const email = JSON.parse(emailRequest.options.body);

    assert.equal(response.status, 200);
    assert.match(result.enquiryId, /^NC-[0-9A-F-]{36}$/);
    assert.equal(emailRequest.url, "https://api.resend.com/emails");
    assert.deepEqual(email.to, ["info@norvellsparkle.co.uk"]);
    assert.equal(email.reply_to, validEnquiry.email);
    assert.equal(email.subject, "NorvellSparkle enquiry: Home cleaning");
    assert.match(email.text, /Phone number: \+44 7917 491830/);
    assert.match(email.text, /I would like to ask about cleaning my home\./);
});

test("rejects invalid enquiries without sending email", async () => {
    globalThis.fetch = async () => {
        assert.fail("Invalid enquiries must not send email.");
    };

    const response = await handler(makeRequest({ ...validEnquiry, subject: "Invalid\r\nSubject" }));
    assert.equal(response.status, 400);
});

test("rejects requests with the honeypot filled", async () => {
    globalThis.fetch = async () => {
        assert.fail("Bot submissions must not send email.");
    };

    const response = await handler(makeRequest({ ...validEnquiry, website: "spam" }));
    assert.equal(response.status, 400);
});

test("does not confirm when Resend rejects the email", async () => {
    globalThis.fetch = async () => new Response("Rejected", { status: 503 });

    const response = await handler(makeRequest(validEnquiry));
    const result = await response.json();

    assert.equal(response.status, 502);
    assert.equal("enquiryId" in result, false);
});
