-- Production Enquiry Privacy Notice v2 (YCN-FULL-V1-M14-NOTICE-01)
-- Run ONCE by the Owner in the Neon SQL Editor at production launch.
-- Do NOT run in non-production environments or during CI.

INSERT INTO privacy_notice_versions (
  notice_version_id,
  notice_type,
  locale,
  jurisdiction_scope,
  environment_scope,
  status,
  default_enquiry_basis_code,
  covers_enquiry_processing,
  covers_product_updates_email,
  content_snapshot,
  content_sha256,
  document_url,
  published_at,
  effective_at,
  superseded_at,
  owner_approved_by,
  owner_approved_at
)
VALUES (
  'ycn-enquiry-notice-v2',
  'enquiry',
  'en-IN',
  'IN',
  'production',
  'published_immutable',
  'voluntary_provision',
  true,
  false,
  $ycn_notice_v2$1. Who we are
YCN Labs is the trading name of Yaseen Sayyad, a sole proprietor based in Hyderabad, India. This policy explains how we handle personal information you share with us through this website or when you contact us directly.
Questions about your information: privacy@ycnlabs.com.

2. What we collect
You can contact us through two forms on this website. In this policy, we call what you send through either form your enquiry.
When you use our contact form, we collect:
- your name and email address;
- the topic you choose;
- your message.
When you send a project brief, we collect:
- your name and email address;
- your answers about your type of business, the service, goals and features you are interested in, the number of pages, how ready your content is, your budget range and your timeline;
- any note you add.
With each enquiry we also record a reference number, its status, whether our notification email was sent, when it was received and updated, and which version of this policy was shown to you.
If you contact us directly by email, WhatsApp or phone, we receive what you send through that service.
Like most websites, our hosting provider automatically records basic technical details of each visit, such as IP address, browser type and time, to run and secure the site.
Our own code sets no cookies. Your browser stores a few settings on your device: your light or dark theme choice, and, until you close the tab, whether you paused the homepage animation and whether the opening animation has already played. These settings contain no personal information, and we don't receive them.
We do not ask for passwords, payment details or other sensitive information. Please don't include them.

3. Why we use it
We use your enquiry only to:
- read and reply to it;
- prepare a quote or proposal if you ask for one;
- protect the forms from spam and abuse;
- keep a record of what you sent and which notice you saw, so we can show how we handled your information.
We do not sell or rent your information. We do not send you marketing messages because you sent an enquiry. If we ever offer updates, we will ask you separately, and saying no will not affect your enquiry.

4. Protecting the forms from abuse
To limit repeated submissions, we turn your IP address into a one-way code using a secret key, and send only that code to our rate-limiting provider, which uses it to count submissions over one hour. We do not store your IP address with your enquiry.
We also keep a one-way fingerprint of each submission so that an accidental repeat does not create a second enquiry. It is kept with your enquiry and deleted with it.

5. Who receives it
We use these service providers. Each receives only what it needs:
- Netlify: hosts this website, processes the forms and keeps standard request logs.
- Neon: our database, which stores your enquiry.
- Upstash: rate limiting. It receives only one-way codes, never the content of your enquiry.
- Resend: sends us a notification of your enquiry and tries to send you a short confirmation. If that email fails, your enquiry is still saved.
- Zoho Mail: our business mailbox, where notifications, replies to our confirmation email and your direct emails arrive.
- WhatsApp (Meta): only if you choose to contact us on WhatsApp.
Some of this processing happens outside India. The forms run in the United States, the database and rate limiting run in Singapore, and emails are sent from Japan. Our mailbox is in India. Netlify may keep its request logs in other countries.
We do not share your information with anyone else unless the law requires it.

6. How long we keep it
- Enquiries: we do not delete enquiries automatically or on a fixed schedule. We keep them until you ask us to delete them, or until we delete them ourselves because we no longer need them.
- If you ask us to delete your enquiry, email privacy@ycnlabs.com and we will delete it, unless the law requires us to keep it.
- If you become a client, the records needed for the project, the agreement and tax are kept separately, for as long as the law requires.
- The record of which policy version you saw, and the technical records that link your submission to your enquiry, are kept with your enquiry and deleted with it, unless the law requires us to keep them longer.
- Backups: our database provider keeps recovery copies for 6 hours, and we keep one copy of the database that we replace every week. After we delete an enquiry, it may remain in these copies for up to about 7 days, until they are replaced.
- Security and access logs are kept for the period the law requires.
- Your theme choice stays in your browser until you clear it. The two animation settings are removed when you close the tab.

7. How we protect it
Only YCN Labs and the service providers listed above can access enquiries. Our accounts with these providers are protected by two-step login. Information sent through this website travels over an encrypted connection (HTTPS). If a security breach affects your information, we will tell you and the authorities as the law requires.

8. Your rights
You can ask us to:
- tell you what information we hold about you and who we shared it with;
- correct, complete or update it;
- delete it, unless the law requires us to keep it;
- stop using it. You can withdraw your agreement as easily as you gave it, by email.
You can also name someone to act for you if you die or cannot act yourself.
Email privacy@ycnlabs.com from the address you used in your enquiry. We may ask you to confirm the request from that address. We reply within the time limits set by law.

9. Grievance Officer and complaints
Grievance Officer: Yaseen Sayyad, privacy@ycnlabs.com. We resolve complaints about how we handle your information within the time limits set by law.
If you are not satisfied with our response, you can complain to the Data Protection Board of India once the Digital Personal Data Protection Act, 2023 gives it that role (from 13 May 2027).

10. Children
YCN Labs works with businesses. Our services are not directed at people under 18. If you are under 18, please do not send us an enquiry.

11. The law and changes to this policy
We handle personal information under India's Information Technology Act, 2000 and its rules and, as its provisions come into force, the Digital Personal Data Protection Act, 2023 and its rules. When this policy changes, we publish a new version with a new number and date, and keep a copy of earlier versions.$ycn_notice_v2$,
  'b393966f4a7d45a01f365ea731ee749c09f99a358f66942e950f601267437c49',
  '/privacy',
  now(),
  now(),
  NULL,
  'Yaseen Sayyad',
  now()
)
ON CONFLICT (notice_version_id) DO NOTHING;

SELECT
  notice_version_id,
  environment_scope,
  status,
  content_sha256,
  encode(sha256(convert_to(content_snapshot, 'UTF8')), 'hex') = content_sha256 AS snapshot_hash_ok
FROM privacy_notice_versions
WHERE notice_version_id = 'ycn-enquiry-notice-v2';
