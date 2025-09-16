const { Telegraf, Markup } = require("telegraf");
const mineflayer = require("mineflayer");
const { pathfinder, Movements, goals } = require("mineflayer-pathfinder");
const { GoalBlock } = goals;
const fs = require("fs");

// ===== إعداد التوكن =====
const bot = new Telegraf("8274575979:AAGx7yST1l2M_0eVGsv-GZbDTu09PF-fgns");

// ===== ملفات البيانات =====
const SERVERS_FILE = "servers.json";

// قراءة السيرفرات من ملف
function loadServers() {
  if (!fs.existsSync(SERVERS_FILE)) return {};
  return JSON.parse(fs.readFileSync(SERVERS_FILE));
}

// كتابة السيرفرات للملف
function saveServers() {
  fs.writeFileSync(SERVERS_FILE, JSON.stringify(usersData, null, 2));
}

let usersData = loadServers();     // userId => [ { ip, port } ]
let botsData = {};                 // userId => { "ip:port": mcBot }
let waitingForServer = {};         // userId => true/false

// ===== دالة تشغيل البوت =====
function startBot(userId, server) {
  const serverKey = `${server.ip}:${server.port}`;
  if (botsData[userId]?.[serverKey]) return;

  const mcBot = mineflayer.createBot({
    host: server.ip,
    port: server.port,
    username: "Meji_bot",
  });

  botsData[userId] = botsData[userId] || {};
  botsData[userId][serverKey] = mcBot;

  mcBot.loadPlugin(pathfinder);

  mcBot.on("spawn", () => {
    mcBot.chat("🚀 Meji_bot انضم للسيرفر!");

    // قفز كل ثانيتين
    const jumpInterval = setInterval(() => {
      if (!mcBot.entity) return clearInterval(jumpInterval);
      mcBot.setControlState("jump", true);
      setTimeout(() => mcBot.setControlState("jump", false), 500);
    }, 2000);
  });

  mcBot.on("chat", (username, message) => {
    if (username === mcBot.username) return;

    if (message.toLowerCase().includes("نام يا بوت")) {
      const bed = mcBot.findBlock({
        matching: block => block.name.includes("bed"),
        maxDistance: 64,
      });
      if (bed) {
        mcBot.chat("😴 راح أروح أنام");
        mcBot.pathfinder.setMovements(new Movements(mcBot));
        mcBot.pathfinder.setGoal(new GoalBlock(bed.position.x, bed.position.y, bed.position.z));
        mcBot.once("goal_reached", () => {
          mcBot.sleep(bed, (err) => {
            if (err) mcBot.chat("❌ ما أكدر أنام");
            else mcBot.chat("✅ نمت!");
          });
        });
      } else {
        mcBot.chat("❌ ماكو سرير قريب");
      }
    }
  });

  mcBot.on("end", () => {
    delete botsData[userId][serverKey];
  });

  mcBot.on("error", (err) => {
    console.log("⚠️ خطأ:", err.message);
  });
}

// ===== /start =====
bot.start((ctx) => {
  const userId = ctx.from.id;
  usersData[userId] = usersData[userId] || [];

  if (usersData[userId].length === 0) {
    return ctx.reply("ماكو سيرفرات مضافة بعد. أضف سيرفر جديد.", Markup.inlineKeyboard([
      Markup.button.callback("➕ إضافة سيرفر", "add_server"),
    ]));
  }

  const buttons = usersData[userId].map(s =>
    Markup.button.callback(`${s.ip}:${s.port}`, `server_${s.ip}_${s.port}`)
  );
  ctx.reply("قائمة السيرفرات:", Markup.inlineKeyboard(buttons, { columns: 1 }));
});

// ===== الأزرار =====
bot.on("callback_query", async (ctx) => {
  const userId = ctx.from.id;
  const data = ctx.callbackQuery.data;
  usersData[userId] = usersData[userId] || [];

  if (data === "add_server") {
    ctx.reply("أرسل IP:PORT للسيرفر مثل play.example.com:25565");
    waitingForServer[userId] = true;
    return ctx.answerCbQuery();
  }

  if (data.startsWith("server_")) {
    const [_, ip, port] = data.split("_");
    const server = usersData[userId].find(s => s.ip === ip && s.port == parseInt(port));
    if (!server) return ctx.answerCbQuery("❌ السيرفر غير موجود");

    const serverKey = `${ip}:${port}`;
    const isRunning = botsData[userId]?.[serverKey] ? true : false;

    const menuButtons = [
      Markup.button.callback(isRunning ? "⏹️ إيقاف البوت" : "▶️ تشغيل البوت", `${isRunning ? "stop" : "start"}_${ip}_${port}`),
      Markup.button.callback("🗑️ حذف السيرفر", `delete_${ip}_${port}`),
    ];
    await ctx.editMessageText(`خيارات السيرفر: ${ip}:${port}`, Markup.inlineKeyboard(menuButtons, { columns: 1 }));
    return ctx.answerCbQuery();
  }

  const [action, ip, port] = data.split("_");
  const server = usersData[userId].find(s => s.ip === ip && s.port == parseInt(port));
  if (!server) return ctx.answerCbQuery("❌ السيرفر غير موجود");

  const serverKey = `${ip}:${port}`;

  if (action === "start") {
    startBot(userId, server);
    ctx.answerCbQuery("🚀 جاري تشغيل البوت...");
  }

  if (action === "stop") {
    if (botsData[userId]?.[serverKey]) {
      botsData[userId][serverKey].end();
      delete botsData[userId][serverKey];
      ctx.answerCbQuery("⏹️ تم إيقاف البوت.");
    } else {
      ctx.answerCbQuery("❌ البوت متوقف أصلاً.");
    }
  }

  if (action === "delete") {
    usersData[userId] = usersData[userId].filter(s => !(s.ip === ip && s.port == parseInt(port)));
    if (botsData[userId]?.[serverKey]) {
      botsData[userId][serverKey].end();
      delete botsData[userId][serverKey];
    }
    saveServers();
    ctx.answerCbQuery("🗑️ تم حذف السيرفر.");
    ctx.editMessageText("تم حذف السيرفر، اضغط /start لعرض قائمة السيرفرات الجديدة.");
  }
});

// ===== إدخال IP:PORT =====
bot.on("message", (ctx) => {
  const userId = ctx.from.id;
  if (!waitingForServer[userId]) return;

  const ipPort = ctx.message.text.trim();
  let ip, port;

  if (ipPort.includes(":")) {
    [ip, port] = ipPort.split(":");
  } else {
    ip = ipPort;
    port = 25565; // بورت افتراضي
  }

  if (!ip) return ctx.reply("❌ الصيغة غير صحيحة!");

  usersData[userId].push({ ip, port: parseInt(port) });
  saveServers();
  ctx.reply(`✅ تم إضافة السيرفر: ${ip}:${port}`);
  waitingForServer[userId] = false;
});

// ===== تشغيل التليجرام بوت =====
bot.launch();
