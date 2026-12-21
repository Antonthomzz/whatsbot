import got from "got";
import jsQR from "jsqr";
import sharp from "sharp";

import {createWorker} from "tesseract.js";
import {bratGen} from "brat-canvas";
import {bratVid} from "brat-canvas/video";
import {Sticker,StickerTypes} from "wa-sticker-formatter";

export async function feature(sock, m) {
   try {
      if (["gic", "pret", "😐"].some(v => m.body.includes(v))) {
         if (!m.fromMe || !m.isQuoted || !m.isMedia)
            return;

         const buffer = await m.getBuffer();

         await sock.sendMessage(m.jid, {
            [m.type]: buffer,
            mimetype: m.media.mimetype,
            caption: m.media.caption || undefined
         });
      }

      const social_validate = m.body.match(/https?:\/\/(?:www\.|m\.|music\.|vm\.|vt\.)?(?:instagram\.com|tiktok\.com|facebook\.com|fb\.watch|threads\.net|threads\.com|youtube\.com|youtu\.be)\/[^\s]+/i)?.[0];

      if (social_validate && !m.body.startsWith(".")) {
         const host = new URL(social_validate).hostname.replace(/^www\./, "");

         m.command =
            host.includes("instagram") ? "instagram" :
            host.includes("tiktok") ? "tiktok" :
            host.includes("facebook") ? "facebook":
            host.includes("threads") ? "threads" :
            null;

         m.text = social_validate;
      }

      if (!m.body.startsWith(".") && !social_validate)
         return;

      switch (m.command) {
         case "toimg": {
            if (!m.isSticker)
               return;

            sharp(await m.getBuffer())
               .png()
               .toBuffer()
               .then(buffer => [buffer]
                  .filter(v => Buffer.isBuffer(v) && v.length)
                  .forEach(v => sock.send_image(m.jid, v))
               );

            break;
         }


         case "scan": {
            if (!(m.isImage || m.isSticker))
               return;

            const buffer = await m.getBuffer();

            const { data, info } = await sharp(buffer)
               .ensureAlpha()
               .raw()
               .toBuffer({ resolveWithObject: true });

            const qr = jsQR(
               new Uint8ClampedArray(data),
               info.width,
               info.height,
               { inversionAttempts: "attemptBoth" }
            );

            if (!qr?.data)
               return sock.send(m.jid, "QR code tidak ditemukan atau tidak terbaca.");

            const text = qr.data.trim();

            let isUrl = false;

            try {
               const parsed = new URL(text);
               isUrl = ["http:", "https:"].includes(parsed.protocol) && !!parsed.hostname;
            } catch {}

            sock.send(m.jid, text, {
               button: [isUrl ? {
                  name: "cta_url",
                  buttonParamsJson: JSON.stringify({
                     display_text: "Buka URL",
                     url: text,
                     merchant_url: text
                  })
               } : {
                  name: "cta_copy",
                  buttonParamsJson: JSON.stringify({
                     display_text: "Salin Teks",
                     copy_code: text
                  })
               }]
            });

            break;
         }


         case "ocr": {
            let worker;

            if (!m.isImage)
               return;

            if (!worker)
               worker = await createWorker("eng");

            const { data } = await worker.recognize(await m.getBuffer());

            const hasil = data.text.trim();

            await sock.send(m.jid, hasil, {
               button: [{
                  name: "cta_copy",
                  buttonParamsJson: JSON.stringify({
                     display_text: "Salin Teks",
                     copy_code: hasil
                  })
               }]
            });

            break;
         }


         case "sticker": {
            if (!(m.isImage || m.isVideo))
               return;

            m.getBuffer().then(buffer => new Sticker(buffer, {
               pack: "Created by",
               author: "Anton",
               type: StickerTypes.FULL,
               quality: 100
            }).toBuffer()).then(buffer => sock.send_sticker(m.jid, buffer));

            break;
         }


         case "brat": {
            if (!m.text)
               return;

            bratGen(m.text.trim(), {
               theme: "white",
               BLUR: 2
            }).then(buff => new Sticker(buff, {
               pack: "Created by",
               author: "Anton",
               type: StickerTypes.FULL,
               quality: 100
            }).toBuffer()).then(buff => sock.send_sticker(m.jid, buff));

            break;
         }


         case "bratvid": {
            if (!m.text)
               return;

            bratVid(m.text.trim(), {
               fast_progress: true,
               theme: "white",
               brat: { BLUR: 2 }
            }).then(buff => new Sticker(buff, {
               pack: "Created by",
               author: "Anton",
               type: StickerTypes.FULL,
               quality: 100
            }).toBuffer()).then(buff => sock.send_sticker(m.jid, buff));

            break;
         }


         case "tiktok": {
            if (!m.text)
               return;

            got(`https://tikwm.com/api/?url=${encodeURIComponent(m.text)}&hd=1`)
               .json()
               .then(({ data }) => {
                  if (data?.images?.length) {
                     return data.images.length > 2
                        ? sock.send_carousel(m.jid, data.images, {
                           title: "TikTok Photo Mode",
                           footer: `Total ${data.images.length} gambar`
                        })
                        : Promise.all(data.images.map(img => sock.send_image_url(m.jid, img)));
                  }

                  const video_url = data?.hdplay || data?.play;

                  if (video_url)
                     return sock.send_video_url(m.jid, video_url);
               });

            break;
         }


         case "threads": {
            if (!m.text)
               return;

            got(`https://www.metadown.my.id/threads?url=${encodeURIComponent(m.text)}`)
               .json()
               .then(r => {
                  return r.code !== 200
                     ? sock.send(m.jid, r.msg);
                     : sock.send_video_url(m.jid, r.data.video_url);
               });

            break;
         }


         case "instagram": {
            if (!m.text)
               return;

            got(`https://www.metadown.my.id/instagram?url=${encodeURIComponent(m.text)}`)
               .json()
               .then(r => {
                  return r.code !== 200
                     ? sock.send(m.jid, r.msg);
                     : sock.send_video_url(m.jid, r.data.video_url);
               });

            break;
         }


         case "facebook": {
            if (!m.text)
               return;

            got(`https://www.metadown.my.id/facebook?url=${encodeURIComponent(m.text)}`)
               .json()
               .then(r => {
                  return r.code !== 200
                     ? sock.send(m.jid, r.msg);
                     : sock.send_video_url(m.jid, r.data.video_url);
               });

            break;
         }
      }
   }

   catch (e) {
      sock.send(m.jid, e.message || "");
   }
}