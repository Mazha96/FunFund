**To:** api@bandsintown.com
**From:** hamazzei@gmail.com
**Subject:** API access request — FunFund (consumer app surfacing local concerts)

---

Hi Bandsintown team,

I'm building FunFund, a mobile app that helps users plan what to do with their weekly "fun budget." It aggregates places and local events, then recommends a handful of options that fit each user's budget and interests for the week or month ahead.

Right now I pull events from Ticketmaster, SeatGeek, and Eventbrite, but the small-venue and indie-concert layer is thin — and that's exactly the kind of plan users most want to discover. Bandsintown is the natural fit, both for the data and for the partnership: I want to enroll in your Impact affiliate program alongside the integration so ticket purchases driven by FunFund are tracked and credited. It's a setup where we both win — your artists get more ticket sales, my users find better concerts, and I earn on the conversions I drive.

What I'd need:

- An `app_id` for the public API — primarily the `/events/search` endpoint with location and date range, so I can show users concerts within ~30 miles of them on a chosen day.
- Volume will be small to start. FunFund is in private development and I'm currently the only user; I expect to open it up to a small group of testers in the next few weeks. My backend rate-limits to roughly 20 events-search invocations per user per day and caches responses aggressively, so total daily request volume is well under a thousand.

Happy to share more about the app or the integration plan if helpful. Looking forward to hearing back.

Thanks,
Hugo A Mazzei
hamazzei@gmail.com
