# Wording approved by Lorna, 6 December 2026

**From:** Dr Lorna Gladwin, by email, 6 Dec 2026, 4:31 pm.

> I'm happy with the wording for the questionnaire page and phone bookings. The signatures look great too, thank you.

That covers everything in `APE-New-Wording-for-Approval.pdf` (sent 1 Dec 2026, built in v1.21.0) and the two email
signatures (v1.22.0, in the dashboard and the signature pack since v1.23.0).

## What was approved

1. **The questionnaire page**, `/questionnaire/` (`src/lib/qlinks.ts`, `src/app/(site)/questionnaire/`):
   - heading "Your pre-appointment questionnaire" and its line;
   - the fields and the button, "Email me my link", and the line under it;
   - the answer after pressing the button (the same whatever was entered), the too-many-tries line, and the
     switched-off message.
2. **The email that page sends**: subject "Your APE questionnaire link", heading "Your questionnaire link", the
   message, the button "Open my questionnaire", the expiry line and the "If you didn't ask for this link" line.
3. **The phone booking line in the welcome email** (`PHONE_TERMS_LINE` in `src/lib/questionnaire.ts`): the links to
   the booking terms and the privacy policy.
4. **Privacy policy section 14, paragraph 1** (it was in the same PDF as a suggested paragraph). Published in v1.24.0:

   > Before your first appointment we may email you a welcome pack and a private link to an online new patient
   > questionnaire. You can also ask for your link on our website by entering the email address you booked with and
   > your date of birth: the link is then emailed to that address, and the page never shows your questionnaire or
   > booking. We may also send you a text with the address of that page, or with a short private link to your
   > questionnaire. Each link is unique to your booking, stops working once your answers are sent, and expires a
   > week after your appointment. The questionnaire asks for health information and about your experience of dental
   > care, so that we can plan your visit safely and make it as comfortable as possible. Answering is voluntary: you
   > can leave any question blank and talk it through with us in person instead.

   The release changes this paragraph only if the dashboard still had the old wording, and moves "Last updated" to
   7 December 2026 only if it still said 25 November 2026. Lorna's email approves "the wording for the questionnaire
   page and phone bookings" and does not name the privacy paragraph on its own, so GYA may want her to confirm it in
   writing.
5. **The email signatures**: approved as they are. Nothing changed.

Items 1 to 3 were already live from v1.21.0; their code comments now say they are approved.
