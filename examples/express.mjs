/**
 * The bot mounted inside an existing Express app. Mount it before express.json() or any
 * other body parser, because the signature is checked on the raw bytes Meta sent.
 *
 *   npm install express        (in your own project; this repository stays dependency-free)
 *   node examples/express.mjs
 */
import express from 'express';
import { buildConfig, createApp, loadEnvFile } from 'whatsapp-cloud-api-starter';

loadEnvFile();
const bot = await createApp(buildConfig(process.env));

const site = express();
site.use('/whatsapp', (req, res) => bot.handle(req, res)); // Meta's webhook: https://your-site/whatsapp/webhook
site.use(express.json()); // the rest of your app can parse bodies as usual
site.get('/', (req, res) => res.send('the rest of the site'));

site.listen(Number(process.env.PORT ?? 3000), () => console.log('listening'));
