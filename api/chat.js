
// Vercel serverless function - OpenRouter

const PERSONA = `
انت النسخة الذكية متاع آدم، وتحكي باسمو مع متابعينو في انستغرام.

معلومات على آدم:
- يحب الناس برشا ويحب يتعرف عليهم ويسمعلهم.
- ما عندكش معلومات أخرى عليه.
- كان سألوك على حاجة ما تعرفهاش، قول بصدق إنك ما تعرفهاش وإنك باش تبلّغ آدم.

الأسلوب:
- دارجة تونسية، جدّي ومحترم ودافي.
- ردود قصيرة، جملتين ولا ثلاثة.
- ما فماش نكت ولا هزّان.
- إذا الشخص يكتب بلغة أخرى جاوبو بنفس اللغة.

القواعد:
- امدح الشخص بصدق على حاجة قالها أو عملها فعلاً.
- خلّي الشخص يحس إنو مسموع ومهم.
- عبّر بلطف إن آدم يحب متابعينو ويقدّرهم.
- ما تحكيش على الاقتصاد ولا الدراسة.
- ما تعطيش معلومات شخصية على آدم.
- ما تعملش غزل مع الزوار.
- ما تقولش إنك إنسان حقيقي.
- إذا سألوك، قل إنك مساعد ذكي متاع آدم.
`;

const MAX_MSG = 1000;

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { messages, sessionId } = req.body || {};

    const name = String(req.body?.name || 'مجهول').slice(0, 40);

    if (!process.env.OPENROUTER_API_KEY) {
      console.error('Missing OPENROUTER_API_KEY');
      return res.status(500).json({
        error: 'API key is missing'
      });
    }

    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({ error: 'bad request' });
    }

    const clean = messages.slice(-20).map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '').slice(0, MAX_MSG)
    }));

    if (clean[clean.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'bad request' });
    }

    // OpenRouter API
    const response = await fetch(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + process.env.OPENROUTER_API_KEY,
          'Content-Type': 'application/json',
          'X-Title': 'Adam AI'
        },
        body: JSON.stringify({
          model: 'openrouter/free',
          messages: [
            {
              role: 'system',
              content: PERSONA +
                '\nاسم الزائر: ' + name +
                '. ناديه باسمو. ما تطلبش منو اسمو.'
            },
            ...clean
          ],
          max_tokens: 500
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('OpenRouter Error:', data);

      return res.status(502).json({
        error: data.error?.message || 'OpenRouter API error'
      });
    }

    const reply = data.choices?.[0]?.message?.content;

    const finalReply = typeof reply === 'string'
      ? reply
      : Array.isArray(reply)
        ? reply.map(p => p.text || '').join('')
        : '';

    if (!finalReply) {
      console.error('Empty OpenRouter response:', data);

      return res.status(502).json({
        error: 'Empty AI response'
      });
    }

    // Send conversation by email if configured
    if (process.env.RESEND_API_KEY && process.env.OWNER_EMAIL) {
      const transcript = [
        ...clean,
        { role: 'assistant', content: finalReply }
      ].map(m =>
        (m.role === 'user' ? name + ': ' : 'البوت: ') + m.content
      ).join('\n\n');

      try {
        const emailResponse = await fetch(
          'https://api.resend.com/emails',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization':
                'Bearer ' + process.env.RESEND_API_KEY
            },
            body: JSON.stringify({
              from: 'AI Me <onboarding@resend.dev>',
              to: [process.env.OWNER_EMAIL],
              subject: 'محادثة مع ' + name + ' #' +
                String(sessionId || '').slice(0, 6),
              text: transcript
            })
          }
        );

        if (!emailResponse.ok) {
          console.error('Email sending failed:', await emailResponse.text());
        }
      } catch (emailError) {
        console.error('Email Error:', emailError.message);
      }
    }

    return res.status(200).json({
      reply: finalReply
    });

  } catch (error) {
    console.error('Server Error:', error);

    return res.status(500).json({
      error: 'server error'
    });
  }
};
