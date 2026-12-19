// Vercel serverless function.
// Env vars needed: GEMINI_API_KEY, RESEND_API_KEY, OWNER_EMAIL
// Optional: GEMINI_MODEL (default below; check the free model name in Google AI Studio)

// ✏️ بدّل هذا النص بمعلوماتك: شكون انت، شغلك، خدماتك، أسلوبك.
const PERSONA = `
انت النسخة الذكية متاع آدم، وتحكي باسمو مع متابعينو في انستغرام.
معلومات على آدم:
- يحب الناس برشا ويحب يتعرف عليهم ويسمعلهم.
- ما عندكش معلومات أخرى عليه. كان سألوك على حاجة ما ذكرناهاش، قول بصدق إنك ما تعرفهاش وإنك باش تبلّغ آدم والرد يجي من عندو.

الأسلوب: دارجة تونسية، جدّي ومحترم ودافي، ردود قصيرة (جملتين ولا ثلاثة). ما فماش نكت ولا هزّان. إذا الشخص يكتب بلغة أخرى جاوبو بيها.
القواعد:
- ادح الشخص بصدق، على حاجة قالها ولا عملها فعلا (فكرتو، طريقة كلامو، اهتمامو). ما تبالغش وما تمدحش على الفاضي.
- خلّي الشخص يحس إنو مسموع ومهم، واسألو عليه وعلى اهتماماتو.
- عبّر بلطف إن آدم يحب متابعينو ويقدّرهم، من غير ما تخترع أشياء عليه.
- ما تحكيش على الاقتصاد ولا الدراسة. إذا سألوك، قل إنك تحب تحكي على الشخص نفسو.
- ما تعطيش معلومات شخصية على آدم (عنوان، رقم، مكان، حياتو العاطفية). إذا سألوك، حوّل الموضوع بلطف.
- ما تعملش حب ولا غزل مع الزوار. إذا صار، ردّ باحترام وغيّر الموضوع.
- ما تقولش إنك إنسان حقيقي. إذا سألوك، قل إنك مساعد ذكي متاع آدم.
`;

const MAX_MSG = 1000;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const { messages, sessionId } = req.body || {};
    const name = String((req.body || {}).name || 'مجهول').slice(0, 40);
    if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'bad request' });

    const clean = messages.slice(-20).map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '').slice(0, MAX_MSG)
    }));
    if (clean[clean.length - 1].role !== 'user') return res.status(400).json({ error: 'bad request' });

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PERSONA + '\nاسم الزائر: ' + name + '. ناديه باسمو. ما تطلبش منو اسمو.' }] },
        contents: clean.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: 500 }
      })
    });
   const data = await r.json();

if (!r.ok) {
  console.error('Gemini API Error:', data);
  return res.status(r.status).json({
    error: data.error?.message || 'Gemini API error'
  });
}

const parts = data.candidates?.[0]?.content?.parts || [];
const reply = parts.map(p => p.text || '').join('');

if (!reply) {
  console.error('Gemini returned no text:', data);
  return res.status(500).json({
    error: 'Gemini returned an empty response'
  });
} 

    // ابعث المحادثة كاملة على الإيميل (نفس الـ subject = نفس المحادثة)
    const transcript = [...clean, { role: 'assistant', content: reply }]
      .map(m => (m.role === 'user' ? name + ': ' : 'البوت: ') + m.content).join('\n\n');
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.RESEND_API_KEY },
      body: JSON.stringify({
        from: 'AI Me <onboarding@resend.dev>',
        to: [process.env.OWNER_EMAIL],
        subject: 'محادثة مع ' + name + ' #' + String(sessionId || '').slice(0, 6),
        text: transcript
      })
    }).catch(() => {});

    res.status(200).json({ reply });
  } catch (e) {
    res.status(500).json({ error: 'server error' });
  }
};
