# Phone bookings and the questionnaire link (v1.21.0)

For Dr Lorna Gladwin, Alex and the APE team. Updated 1 December 2026.

## Add a phone booking and send the welcome pack

1. In the dashboard, open **Bookings** and press **Add a booking**.
2. Enter the patient's first and last name, email, mobile and date of birth. These are the same details Book Now asks
   for. Patients under 18 at the appointment need a parent or guardian's name.
3. Choose the **day** and **time** from the website's own times. Booked and blocked times can't be chosen.
   - For a time the website doesn't offer, tick **Allow another time**. The warning says which website times it
     overlaps, because those are blocked too.
4. Choose the **fee**: $350, or the $250 opening special while it's open (switched on, inside its dates, places
   left). A phone booking at the special uses one of its places.
5. Choose what happened with the **deposit**: taken in practice, no deposit for this booking, or not paid yet. You
   can add a short note. No payment link is sent. When it's paid later, press **Mark received manually**.
6. Leave **Send the welcome pack now** ticked, then press **Add booking**.

The booking is Confirmed straight away, marked **Added by the team (phone)**, and the time disappears from Book Now.
Everything else works as for a website booking: the team email, the onboarding call, notes, the questionnaire,
treatment plans and Cancel (which frees the time again).

Phone bookings didn't tick the online terms, so the booking records "Terms: not accepted online (booked by phone)".
The welcome email links to the booking terms and the privacy policy.

## Hold a time without a patient

Use **Availability > Block a time**. The time disappears from Book Now until you unblock it.

## The questionnaire link for text reminders

Put this in the reminder template (for example in Core Practice):

> Before your APE appointment, please fill in your questionnaire: theanxiouspatientexperience.com.au/questionnaire
> (enter your email and date of birth and we'll email your link)

When a patient enters the email they booked with and their date of birth, their private link is emailed to them. It
only goes out if those match an upcoming booking whose questionnaire hasn't been sent back yet. The page always shows
the same message, so it never says whether someone has a booking.

**Why it emails the link rather than opening the questionnaire straight away:** the questionnaire holds health
information. Sending the private link to the inbox the patient booked with means only they can open their answers,
even if someone else knows their email and date of birth.

## Copy one patient's link (for a personal text)

On the booking, press **Copy questionnaire link** under the questionnaire status. This makes a short private link
(theanxiouspatientexperience.com.au/q/ and 10 letters) and copies it, ready to paste into a text.

- Only people with **Can view patient questionnaires** can copy a link, because the link opens the patient's saved
  answers.
- Each press makes a new link. The link in the welcome email keeps working, and answers saved so far are kept.
- Every copy is recorded: who made it and when. The link itself is never recorded.
- If the patient has already sent their questionnaire back, or the appointment was more than a week ago, it says so
  instead.

## Privacy policy section 14, first paragraph (approved 6 Dec 2026, published in v1.24.0)

Section 14 used to say the link "is unique to your booking, works once and stops working a week after your
appointment". Lorna approved the new wording with the rest of this release's wording on 6 Dec 2026, and v1.24.0
publishes it (only where the dashboard still had the old paragraph). It now reads:

> Before your first appointment we may email you a welcome pack and a private link to an online new patient
> questionnaire. You can also ask for your link on our website by entering the email address you booked with and your
> date of birth: the link is then emailed to that address, and the page never shows your questionnaire or booking. We
> may also send you a text with the address of that page, or with a short private link to your questionnaire. Each
> link is unique to your booking, stops working once your answers are sent, and expires a week after your
> appointment. The questionnaire asks for health information and about your experience of dental care, so that we can
> plan your visit safely and make it as comfortable as possible. Answering is voluntary: you can leave any question
> blank and talk it through with us in person instead.

The other two paragraphs of section 14 stay as they are. See `docs/APPROVED-WORDING-2026-12-06.md`.
