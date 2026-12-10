# Sending an email to a patient

Updated 10 December 2026 (v1.25.0).

For a check-in after treatment, or an update for one patient. The APE header and footer are already in place; you
write the subject and the message.

## Open it

- In **Bookings**, press **Send an email** under the patient's email address (or in the booking's details), or
- go to **Send an email** in the menu and search by name, email or booking reference.

A patient with more than one booking shows once (matched on their email address).

## Write it

- **To** is the patient's name and the email on their booking. You can't change it. One patient per email.
- **Subject:** type your own.
- **Start from a saved message** fills in wording you saved earlier. It starts with "Post-treatment check-in" and
  "Practice update", each just "Hi {first_name}," and the sign-off, for you to write.
- **The message:** paragraphs, **B** for bold, *I* for italics, bulleted and numbered lists, and links.
- **Insert** adds the patient's details, filled in when it is sent:
  - `{first_name}`: their first name;
  - `{appointment_date}`: their next appointment, or their last one if there isn't a next one;
  - `{dentist}`: the clinician in Treatment plans > Settings;
  - `{practice_phone}`: the practice phone number;
  - **Treatment plan link**: a secure link to their newest finalised plan. It is made new when you send. Like Send
    again on a plan, any earlier link to that plan stops working. It needs "Can create and view treatment plans".
- The header (logo) and footer (where appointments are held, the APE email and phone, the website and privacy policy,
  and why they got the email) are greyed out: they are on every email and can't be changed here.
- It saves as a draft a couple of seconds after you stop typing. Come back to it any time; **Delete draft** removes it.
- **Save as a saved message** keeps the subject and message to reuse. Use `{first_name}`, not the patient's name:
  a saved message can't hold a patient's name or email. **Manage saved messages** renames or deletes them.

Email isn't a secure channel. Please don't include detailed treatment or health information. For treatment details,
send the patient their treatment plan link instead.

## Check and send

- **Preview** shows the whole email as the patient will see it, on a computer or a phone.
- **Send a test to myself** sends it to your own login email, with "TEST:" in the subject. Nothing goes to the patient.
- **Send to {first name}** asks once ("Send this email to ... at ...?"), then sends it from the website, like the
  welcome emails. Replies go to the APE inbox.
- The same wording checks as treatment plans run first (the AHPRA words a plan can't use), and sedation or happy gas
  needs the line about talking through how it works and its risks.
- If it can't be sent, you see a plain message and your draft stays.

## Afterwards

- **Emails sent to this patient** lists each one (sent or not, by whom, when). **View** shows it as it went.
- A copy is kept, encrypted, for as long as the patient's treatment plans (7 years, or until they turn 25).
- The audit log (Treatment plans > Audit log, for GYA) records who sent or saved what, and when, with the booking
  reference only. Never the subject or the message.

## Why not several patients at once

The bookings don't record whether a patient agreed to updates or marketing, and the privacy policy says marketing only
goes to people who agreed to it, with a way to unsubscribe in every message. An update that is part of a patient's
care can go one at a time. To send one message to a group, we'd first add an optional tick on Book Now ("Keep me
updated") and an unsubscribe link and list, and only patients who ticked it could be chosen.
