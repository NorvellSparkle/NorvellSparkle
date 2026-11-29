import { randomUUID } from "node:crypto";

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
});

const trimmedString = (value, maxLength) => (
    typeof value === "string" && value.trim().length <= maxLength
        ? value.trim()
        : null
);

export default async (request) => {
    if (request.method !== "POST") {
        return jsonResponse({ error: "Method not allowed." }, 405);
    }

    let enquiry;
    try {
        enquiry = await request.json();
    } catch {
        return jsonResponse({ error: "Request must contain valid JSON." }, 400);
    }

    if (!enquiry || typeof enquiry !== "object" || Array.isArray(enquiry)) {
        return jsonResponse({ error: "Enquiry details are invalid." }, 400);
    }

    if (enquiry.website !== undefined && (typeof enquiry.website !== "string" || enquiry.website.trim())) {
        return jsonResponse({ error: "Enquiry details are invalid." }, 400);
    }

    const name = trimmedString(enquiry.name, 100);
    const phone = trimmedString(enquiry.phone ?? "", 40);
    const email = trimmedString(enquiry.email, 254);
    const subject = trimmedString(enquiry.subject, 120);
    const message = trimmedString(enquiry.message, 4000);

    if (
        !name
        || !email
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || phone === null
        || !subject
        || /[\r\n]/.test(subject)
        || !message
    ) {
        return jsonResponse({ error: "Please check the enquiry details and try again." }, 400);
    }

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!apiKey || !from) {
        console.error("Contact email is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.");
        return jsonResponse({ error: "Email is temporarily unavailable. Please try again later." }, 503);
    }

    const enquiryId = `NC-${randomUUID().toUpperCase()}`;
    const emailText = [
        `Enquiry ID: ${enquiryId}`,
        `Name: ${name}`,
        `Phone number: ${phone || "Not provided"}`,
        `Email address: ${email}`,
        `Subject: ${subject}`,
        "",
        "Message:",
        message
    ].join("\n");

    try {
        const emailResponse = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                from,
                to: ["info@norvellsparkle.co.uk"],
                reply_to: email,
                subject: `NorvellSparkle enquiry: ${subject}`,
                text: emailText
            }),
            signal: AbortSignal.timeout(10000)
        });

        if (!emailResponse.ok) {
            console.error(`Resend rejected contact email with status ${emailResponse.status}.`);
            return jsonResponse({ error: "Your enquiry could not be sent. Please try again later." }, 502);
        }
    } catch (error) {
        console.error("Could not send contact email:", error);
        return jsonResponse({ error: "Your enquiry could not be sent. Please try again later." }, 502);
    }

    return jsonResponse({ enquiryId });
};
