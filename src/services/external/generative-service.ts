import openai from '../../config/openai.js';

export async function generateTextContentUsingAi(prompt: string) {
  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    // temperature: 0.9,
    // top_p: 0.9,
    messages: [{ role: 'user', content: prompt }],
  });
  return response.choices[0].message.content;
}
