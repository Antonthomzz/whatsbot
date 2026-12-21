import got from "got";
import { CookieJar } from 'tough-cookie';
import {
   proto,
   prepareWAMessageMedia,
   generateWAMessageFromContent
} from "@whiskeysockets/baileys"


export function get_buffer(url) {
    return got(url, {
       cookieJar: new CookieJar(),
       headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' },
       responseType: "buffer"
    }).then(({ body }) => {
       const buffer = Buffer.from(body);

       if (!buffer.length)
          throw new Error("Buffer kosong");

       return buffer;
    });
}


export function socket(sock) {
   const USER_ID = { userJid: sock.user.id };
   const UPLOAD = { upload: sock.waUploadToServer };

   const contextInfo = {
      isForwarded: true,
      forwardingScore: 999
   };

   const additionalNodes = [{
      tag: "biz",
      attrs: {
         actual_actors: "2",
         host_storage: "2",
         privacy_mode_ts: String(Math.floor(Date.now() / 1000) - 77980457)
      },
      content: [{
         tag: "interactive",
         attrs: {
            type: "native_flow",
            v: "1"
         },
         content: [{
            tag: "native_flow",
            attrs: {
               v: "9",
               name: "mixed"
            }
         }]
      }, {
         tag: "quality_control",
         attrs: {
            source_type: "third_party"
         }
      }]
   }];


   sock.send = (jid, text, options={}) => {
      const buttons = options.button || [];

      const _interactiveMessage = {
         interactiveMessage: {
            body: { text },
            contextInfo,
            nativeFlowMessage: {
               buttons
            }
         }
      };

      const _extendedTextMessage = {
         extendedTextMessage: {
            text,
            contextInfo: {
               ...contextInfo
            }
         }
      };

      const msg = generateWAMessageFromContent(
         jid, buttons.length ?
            _interactiveMessage :
            _extendedTextMessage,
         USER_ID
      );

      return sock.relayMessage(jid, msg.message, {
         messageId: msg.key.id,
         additionalNodes
      });
   };


   sock.send_video = async (jid, buffer, caption = "", options = {}) => {
      const media = await prepareWAMessageMedia({ video: buffer }, UPLOAD);

      const msg = generateWAMessageFromContent(jid, {
         videoMessage: {
            ...media.videoMessage,
            caption,
            ...options,
            contextInfo,
         }
      }, USER_ID);

      return sock.relayMessage(jid, msg.message, {
         messageId: msg.key.id,
         additionalNodes
      });
   };


   sock.send_video_url = async (jid, url, caption="", options={}) => {
      const buffer = await get_buffer(url);
      return sock.send_video(jid, buffer, caption, options);
   }


   sock.send_image = async (jid, buffer, caption="", options={}) => {
      const media = await prepareWAMessageMedia({ image: buffer }, UPLOAD);

      const msg = generateWAMessageFromContent(jid, {
         imageMessage: {
            ...media.imageMessage,
            caption,
            ...options,
            contextInfo,
         }
      }, USER_ID);

      return sock.relayMessage(jid, msg.message, {
         messageId: msg.key.id,
         additionalNodes
      });
   };


   sock.send_image_url = async (jid, url, caption="", options={}) => {
      const buffer = await get_buffer(url);
      return sock.send_image(jid, buffer, caption, options);
   }


   sock.send_sticker = async (jid, buffer, options={}) => {
      const media = await prepareWAMessageMedia({ sticker: buffer }, UPLOAD);

      const msg = generateWAMessageFromContent(jid, {
         stickerMessage: {
            ...media.stickerMessage,
            ...options,
            contextInfo
         }
      }, USER_ID);

      return sock.relayMessage(jid, msg.message, {
         messageId: msg.key.id,
         additionalNodes
      });
   };


   sock.send_carousel = async (jid, urls=[], { title, footer }={}) => {
      const cards = await Promise.all(
         urls.map(async url => {
            const buffers = await get_buffer(url);
            const media = await prepareWAMessageMedia({ image: buffers }, UPLOAD);

            return proto.Message.InteractiveMessage.fromObject({
               header: {
                  hasMediaAttachment: true,
                  imageMessage: media.imageMessage
               },
               nativeFlowMessage: {
                  buttons: []
               }
            });
         })
      );

      const msg = generateWAMessageFromContent(jid, {
         viewOnceMessage: {
            message: {
               interactiveMessage: proto.Message.InteractiveMessage.fromObject({
                  body: { text: title },
                  footer: { text: footer },
                  carouselMessage: { cards },
                  contextInfo
               })
            }
         }
      }, USER_ID);

      return sock.relayMessage(jid, msg.message, {
         messageId: msg.key.id,
         additionalNodes
      });
   };

   return sock;
}