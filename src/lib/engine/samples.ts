export const SAMPLE_SETTING = `Rep: Hi Ananya, is this a good time to speak?
Prospect: Yeah, I have a few minutes.
Rep: Great, so tell me, what do you do and how much are you making right now?
Prospect: I'm a business coach. Around 70 thousand a month. Referrals mostly.
Rep: Nice. And what's your budget for a program like this?
Prospect: I don't know, depends. What does it cost?
Rep: Our mentorship is 1.5 lakh. We help coaches build a predictable client system. We've helped a lot of people.
Prospect: Okay... can you send me the details on WhatsApp? I need to think about it.
Rep: Sure, no problem. Take your time. I'll follow up next week. Also I can do a small discount if that helps.
Prospect: Okay, send it.
Rep: Perfect, talk soon.`;

export const SAMPLE_CLOSING = `Rep: Hey Rohan, good to connect. Let me tell you how this call will go. First I'll understand you, then I'll show you the program, then we decide.
Prospect: Fine. Just tell me the price also, I have another call.
Rep: Sure. So what's the biggest problem in your sales right now?
Prospect: Closing. Leads come, they say they'll think, and they vanish.
Rep: Got it. Our closing system fixes that. We have weekly calls, scripts, and a community. Most clients close 6 out of 10.
Prospect: Hmm. I already know sales basics. I have tried courses before.
Rep: This is different because we hold you accountable. The investment is 2 lakh. If money is an issue I can split it into 4 EMIs today.
Prospect: It's expensive. And I need to talk to my wife. Also maybe next month is better, this batch is hectic.
Rep: I understand. Take your time, speak to your wife, and let me know. I'll send a proposal on WhatsApp.
Prospect: Okay, I'll get back to you.
Rep: Great, looking forward.`;

export const SAMPLE_META = {
  setting: {
    id: "sample-setting",
    title: "Sample setting call — Ananya, business coach",
    callType: "setting" as const,
    niche: "Business Coach",
    transcript: SAMPLE_SETTING,
  },
  closing: {
    id: "sample-closing",
    title: "Sample closing call — Rohan, agency owner",
    callType: "closing" as const,
    niche: "Agency Owner",
    transcript: SAMPLE_CLOSING,
  },
};
