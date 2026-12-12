function getFallback(details = {}) {
  const name = details.name || 'Session';
  const category = details.category || 'General';
  const date = details.date || '';
  const location = details.location || '';
  return `${name} is a ${category} session scheduled on ${date} at ${location}.`;
}

function sanitizeNotes(notes = '') {
  if (typeof notes !== 'string') return '';
  const emailRegex = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
  return notes.replace(emailRegex, '');
}

export async function suggestDescription(details, { client, apiKey = process.env.GEMINI_API_KEY, timeoutMs = 5000 } = {}) {
  if (!apiKey) {
    return { text: getFallback(details), source: 'fallback' };
  }

  const actualClient = client || (async (prompt, signal) => {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      }),
      signal
    });
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    const data = await response.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text;
  });

  const notesClean = sanitizeNotes(details?.notes);
  const prompt = `Write a short, friendly description (maximum 2 sentences, no questions, no lists, no markdown) of this university club session, for students.\nName: ${details?.name || ''}\nCategory: ${details?.category || ''}\nDate: ${details?.date || ''}\nLocation: ${details?.location || ''}\nNotes: ${notesClean}`;

    const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let rawText;
  try {
    const clientPromise = Promise.resolve().then(() => actualClient(prompt, controller.signal));
    const timeoutPromise = new Promise((_, reject) => {
      controller.signal.addEventListener('abort', () => {
        reject(new Error('Timeout or aborted'));
      }, { once: true });
    });
    rawText = await Promise.race([clientPromise, timeoutPromise]);
  } catch (err) {
    return { text: getFallback(details), source: 'fallback' };
  } finally {
    clearTimeout(timer);
  }

  if (typeof rawText !== 'string' || !rawText.trim() || rawText.length > 600) {
    return { text: getFallback(details), source: 'fallback' };
  }

  return { text: rawText, source: 'model' };
}

