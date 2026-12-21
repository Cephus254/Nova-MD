// ============================================================================
//  Download sources
//
//  The song / video / TikTok / Instagram / Facebook / Pinterest commands try
//  the sources below IN ORDER and use the first one that works.
//
//  These are free community services. They come and go, so:
//    * run  .checkapi  (owner only) to see which ones answer from your server
//    * to add a source, copy a line and change the address; {url} is replaced
//      with the link the user sent, {q} with the search text
//    * to remove a dead one, delete its line
//
//  A source may also define  parse(json) -> { url, title }  when its answer has
//  a known shape; otherwise the answer is searched for the media link.
// ============================================================================

const tikwmFix = (u) => (u && u.startsWith('/') ? `https://www.tikwm.com${u}` : u);

module.exports = {
  // YouTube -> audio file
  ytAudio: [
    { name: 'siputzx', url: 'https://api.siputzx.my.id/api/d/ytmp3?url={url}' },
    { name: 'davidcyril', url: 'https://apis.davidcyriltech.my.id/youtube/mp3?url={url}' },
    { name: 'ryzendesu', url: 'https://api.ryzendesu.vip/api/downloader/ytmp3?url={url}' },
    { name: 'gifted', url: 'https://api.giftedtech.co.ke/api/download/ytmp3?apikey=gifted&url={url}' },
  ],

  // YouTube -> video file
  ytVideo: [
    { name: 'siputzx', url: 'https://api.siputzx.my.id/api/d/ytmp4?url={url}' },
    { name: 'davidcyril', url: 'https://apis.davidcyriltech.my.id/youtube/mp4?url={url}' },
    { name: 'ryzendesu', url: 'https://api.ryzendesu.vip/api/downloader/ytmp4?url={url}' },
    { name: 'gifted', url: 'https://api.giftedtech.co.ke/api/download/ytmp4?apikey=gifted&url={url}' },
  ],

  // TikTok -> video without watermark
  tiktok: [
    {
      name: 'tikwm',
      url: 'https://www.tikwm.com/api/?url={url}&hd=1',
      parse: (j) => {
        const d = j?.data;
        if (!d) return null;
        return {
          url: tikwmFix(d.hdplay || d.play),
          title: d.title || '',
          author: d.author?.nickname || d.author?.unique_id || '',
          music: tikwmFix(d.music),
          images: Array.isArray(d.images) ? d.images : [],
        };
      },
    },
    { name: 'siputzx', url: 'https://api.siputzx.my.id/api/d/tiktok?url={url}' },
    { name: 'ryzendesu', url: 'https://api.ryzendesu.vip/api/downloader/ttdl?url={url}' },
    { name: 'davidcyril', url: 'https://apis.davidcyriltech.my.id/download/tiktok?url={url}' },
  ],

  // Instagram posts, reels and stories
  instagram: [
    { name: 'siputzx', url: 'https://api.siputzx.my.id/api/d/igdl?url={url}' },
    { name: 'ryzendesu', url: 'https://api.ryzendesu.vip/api/downloader/igdl?url={url}' },
    { name: 'davidcyril', url: 'https://apis.davidcyriltech.my.id/instagram?url={url}' },
  ],

  // Facebook videos
  facebook: [
    { name: 'siputzx', url: 'https://api.siputzx.my.id/api/d/fb?url={url}' },
    { name: 'ryzendesu', url: 'https://api.ryzendesu.vip/api/downloader/fbdl?url={url}' },
    { name: 'davidcyril', url: 'https://apis.davidcyriltech.my.id/facebook2?url={url}' },
  ],

  // Pinterest image search
  pinterest: [
    { name: 'siputzx', url: 'https://api.siputzx.my.id/api/s/pinterest?query={q}' },
    { name: 'ryzendesu', url: 'https://api.ryzendesu.vip/api/search/pinterest?query={q}' },
  ],

  // AI chat. {q} = the question. The answer is plain text, or JSON with a text field.
  aiText: [
    { name: 'pollinations', url: 'https://text.pollinations.ai/{q}?model=openai' },
    { name: 'siputzx', url: 'https://api.siputzx.my.id/api/ai/gpt3?prompt=You%20are%20a%20helpful%20WhatsApp%20assistant.&content={q}' },
    { name: 'ryzendesu', url: 'https://api.ryzendesu.vip/api/ai/chatgpt?text={q}' },
  ],

  // AI pictures. {q} = the description. The answer IS the image.
  aiImage: [
    { name: 'pollinations', url: 'https://image.pollinations.ai/prompt/{q}?width=1024&height=1024&nologo=true' },
    { name: 'pollinations-flux', url: 'https://image.pollinations.ai/prompt/{q}?model=flux&width=1024&height=1024&nologo=true' },
  ],

  // Text to speech. {q} = text. The answer IS an mp3 file.
  tts: [
    { name: 'google', url: 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl={lang}&q={q}' },
  ],

  // QR codes. {q} = text. The answer IS a picture.
  qr: [
    { name: 'qrserver', url: 'https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=10&data={q}' },
    { name: 'quickchart', url: 'https://quickchart.io/qr?size=600&margin=2&text={q}' },
  ],

  // Anime pictures: sfw categories from waifu.pics
  anime: [{ name: 'waifu.pics', url: 'https://api.waifu.pics/sfw/{q}' }],

  // Memes. {q} = subreddit (empty = random)
  meme: [
    { name: 'meme-api', url: 'https://meme-api.com/gimme/{q}' },
  ],

  // Website screenshots (returns the image itself)
  screenshot: [
    { name: 'thum.io', url: 'https://image.thum.io/get/width/1280/crop/800/noanimate/{rawurl}' },
    { name: 'wordpress-mshots', url: 'https://s0.wp.com/mshots/v1/{url}?w=1280&h=800' },
  ],
};
