const config = require('../set');
const { pick } = require('../lib/utils');

// Hybrid source:
//   1. Try the public Truth or Dare API (gives a much bigger variety).
//   2. If it is down, slow, or returns something odd, use the built-in lists below.
// Rating (set TD_RATING in set.js): pg, pg13 or r
const API = 'https://api.truthordarebot.xyz/v1';
const TIMEOUT_MS = 4000;

const TRUTHS = [
  'What is the most embarrassing thing you have done in public?',
  'What is the last lie you told?',
  'What is a secret talent nobody here knows about?',
  'Who in this group would you trust with your phone for a day?',
  'What is the silliest thing you are afraid of?',
  'What is the worst gift you have ever received?',
  'What is the longest you have gone without a shower?',
  'Which song do you secretly love but never admit to?',
  'What is the most childish thing you still do?',
  'What was your most awkward moment at school?',
  'If you could swap lives with someone here for a week, who would it be?',
  'What is the weirdest dream you remember?',
  'What is one habit of yours that annoys other people?',
  'What is the most money you have wasted on something useless?',
  'Have you ever pretended to be sick to skip something? What was it?',
  'What is your biggest pet peeve?',
  'What app do you spend the most time on, and how many hours a day?',
  'What is the worst food you have ever eaten?',
  'Who was your first celebrity crush?',
  'What is the nicest thing someone has done for you?',
  'What is something you did as a kid that you would be embarrassed about now?',
  'What is the one thing you would change about yourself?',
  'Have you ever laughed at the wrong moment? What happened?',
  'What is your most used emoji, and why?',
  'What is the strangest thing in your phone gallery right now?',
  'What is a rule you break all the time?',
  'What do you do when you are home alone that nobody knows?',
  'If you won a million dollars today, what is the first thing you would buy?',
  'What is the most trouble you have ever been in?',
  'What is one thing you wish you could tell your younger self?',
];

const DARES = [
  'Send a voice note singing the chorus of your favourite song.',
  'Change your WhatsApp status to "I love vegetables" for one hour.',
  'Send the last photo in your gallery to this chat (if you are comfortable).',
  'Type the next 3 messages using only emojis.',
  'Speak in an accent for the next 10 minutes of the chat.',
  'Send a voice note saying a tongue twister three times fast.',
  'Write a short poem about the person above you in this chat.',
  'Send a selfie making your silliest face.',
  'Say "I am a potato" in a voice note.',
  'Let the group choose your profile picture for the next hour.',
  'Send a message in all caps for the next 5 minutes.',
  'Do 15 jumping jacks and send a voice note of how out of breath you are.',
  'Describe your day using only movie titles.',
  'Send a voice note doing your best animal impression.',
  'Text the 5th contact in your list "I just learned something amazing" and do not explain.',
  'Write the alphabet backwards in one message, no mistakes.',
  'Send a voice note telling a joke with a straight face.',
  'Rename yourself to something the group picks for one hour.',
  'Send a drawing of a cat using only your phone, in under one minute.',
  'Say something nice about every person who replies after you.',
  'Send a voice note reading your last text message in a dramatic voice.',
  'Do a dance move and send a short video (if you are comfortable).',
  'Eat a spoon of something spicy or sour and tell us how it went.',
  'Compliment the admin in the most over-the-top way you can.',
  'Send your best impression of a news presenter in a voice note.',
  'Talk like a pirate until your next turn.',
  'Balance something on your head for 10 seconds and send proof.',
  'Write a 3-line rap about this group.',
  'Say the last word of every message you send backwards for 5 minutes.',
  'Send a voice note hyping yourself up like you just won a championship.',
];

async function fromApi(kind) {
  const rating = (config.TD_RATING || 'pg').toLowerCase();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}/${kind}?rating=${encodeURIComponent(rating)}`, {
      signal: controller.signal,
      headers: { 'user-agent': 'NOVA-MD' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = typeof data?.question === 'string' ? data.question.trim() : '';
    return text && text.length < 400 ? text : null;
  } catch {
    return null; // network problem, timeout or bad JSON: use the built-in list
  } finally {
    clearTimeout(timer);
  }
}

async function getPrompt(kind) {
  const online = await fromApi(kind);
  if (online) return { text: online, source: 'online' };
  return { text: pick(kind === 'truth' ? TRUTHS : DARES), source: 'built-in' };
}

async function send(ctx, kind) {
  const { sock, from, m, sender } = ctx;
  const { text } = await getPrompt(kind);
  const label = kind === 'truth' ? '🟦 *TRUTH*' : '🟥 *DARE*';
  await sock.sendMessage(
    from,
    { text: `${label}\n\n@${sender.split('@')[0].split(':')[0]}, ${text}`, mentions: [sender] },
    { quoted: m }
  );
}

module.exports = [
  {
    name: 'truth',
    category: 'Fun',
    desc: 'Get a truth question',
    async run(ctx) {
      await send(ctx, 'truth');
    },
  },
  {
    name: 'dare',
    category: 'Fun',
    desc: 'Get a dare',
    async run(ctx) {
      await send(ctx, 'dare');
    },
  },
  {
    name: 'td',
    aliases: ['truthordare'],
    category: 'Fun',
    desc: 'Random truth or dare',
    async run(ctx) {
      await send(ctx, Math.random() < 0.5 ? 'truth' : 'dare');
    },
  },
];

// exposed for testing
module.exports.__internals = { TRUTHS, DARES, getPrompt };
