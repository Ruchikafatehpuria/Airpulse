# 5-minute demo plan

**Before you start:** run `cd server && ./run.sh`, open http://localhost:5050, and plug in the node (or run
`python simulate_node.py --server`). Put the Telegram/WhatsApp phone on the table.

| Time | Show | Say |
|------|------|-----|
| 0:00 | Title slide | "In Delhi NCR people get **zero hours** of warning before a bad-air day. We built a system that warns them the night before." |
| 0:30 | The node on the table, Serial Monitor | "₹1,200 of parts: ESP32, MQ-135 for gases, DHT22 for temperature and humidity. It sends to ThingSpeak every minute." |
| 1:15 | Dashboard hero card | "This is tomorrow's forecast for Delhi, from live data. The level, the expected AQI on the official CPCB scale, and what it means for Arjun, Suresh and Priya." |
| 2:00 | "Why this warning?" panel | "No black box. Calm wind adds points, a cold night adds points, a low mixing layer (the inversion that traps smog) adds points. A windy night takes points away." |
| 2:45 | Chart | "This is the coupling the problem asks for: when the wind (blue) and mixing height (shaded) drop at night, the AQI bars climb." |
| 3:15 | Alert preview tabs → **Send test alert** | "At 8 PM everyone gets this in English and Hindi, with advice for their job." Show the phone. |
| 4:00 | Back-test card | "Does it work? Replaying the last 60-75 days of real Delhi data, it is right on about 83 % of days, against 71-72 % for 'tomorrow will be like today'. The official system caught only 5 of 14 severe episodes last year." |
| 4:40 | Roadmap slide | "Next: compare against the nearest CPCB station and pilot with riders, traffic police and teachers." |

---

## Likely viva questions

**Q: The MQ-135 doesn't measure PM2.5. Isn't the sensor useless?**
It measures gases (NOx, NH₃, benzene, smoke), so it is a *local trend* signal. That is why it is worth only 1 of
17 points. PM levels come from the CAMS model on the CPCB scale. The upgrade path is a PMS5003 laser PM sensor
(≈ ₹1,800).

**Q: Why not machine learning?**
With about 90 days of data, a model would overfit, and we couldn't explain its warnings. The rule's thresholds
come from published Delhi studies and our calibration, every point is visible, and its accuracy is measured with
a back-test.

**Q: What is the mixing layer / boundary-layer height?**
It is the depth of air near the ground that mixes freely. On cold, calm nights it can shrink to under 50 m, so all
the smoke from vehicles and burning is squeezed into a thin layer. That is the temperature inversion.

**Q: How do you know your accuracy figure isn't inflated?**
We report what inflates it: the back-test uses *observed* past weather instead of the forecast, so live skill will
be a little lower, and we turned off the model term to avoid leaking the answer. We also compare against two
baselines ("always warn" and "tomorrow = today").

**Q: How did you choose 8 PM?**
It is late enough for an accurate overnight weather forecast, and early enough to book a cab, arrange N95 masks or
ask for indoor duty (from Priya's journey map).

**Q: What does it cost to run?**
Hardware is ≈ ₹1,200 one-time. The weather and AQ APIs, ThingSpeak (free tier) and Telegram are free. Twilio SMS
costs a few rupees per message, and the WhatsApp sandbox is free for testing.

**Q: How would it scale?**
More nodes (idea 7, the balcony network) feed the same server. Each subscriber can have their own
latitude/longitude, and the rule runs per location in milliseconds.

**Q: Why do numbers differ between apps?**
Different scales (US EPA vs Indian NAQI), different sensors and different averaging. We use the Indian NAQI with
24-hour averages, like CPCB.
