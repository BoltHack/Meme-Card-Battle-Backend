import { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";

import { initLogger } from "../../config/ConfigLogger";

import UsersModel from "../../models/UsersModel";
import PasswordResetsModel from "../../models/account/PasswordResetsModel";

require("dotenv").config();

const { ACCESS_TOKEN_SECRET, REFRESH_TOKEN_SECRET } = process.env;
const crypto_key = crypto.scryptSync("@#$%^&$#%^UYJHGFRET$%", "1841564894", 32);

function parseMaxAge(duration: string) {
  const unit = duration.slice(-1);
  const amount = parseInt(duration.slice(0, -1), 10);

  switch (unit) {
    case "s":
      return amount * 1000;
    case "m":
      return amount * 60 * 1000;
    case "h":
      return amount * 60 * 60 * 1000;
    case "d":
      return amount * 24 * 60 * 60 * 1000;
    default:
      throw new Error("Выбраное время не найдено");
  }
}

function generateRandomNumber() {
  const min = 10000;
  const max = 99999;
  return Math.floor((Math.random() + (Date.now() % 1)) * (max - min + 1)) + min;
}

function encrypt(text: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", crypto_key, iv);

  const encrypted = Buffer.concat([
    cipher.update(text, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([iv, authTag, encrypted]).toString("base64");
}

function decrypt(payload: string) {
  const data = Buffer.from(payload, "base64");
  const iv = data.subarray(0, 12);
  const authTag = data.subarray(12, 28);
  const encrypted = data.subarray(28);

  const decipher = crypto.createDecipheriv("aes-256-gcm", crypto_key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

async function getClientIp(req: CustomRequest) {
  let ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.ip;

  if (ip === "::1") {
    ip = "127.0.0";
  }

  return ip;
}

function sendRecoveryHtml(reset_code: string) {
  return `
  <!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Код подтверждения | MCB</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f4f6f9; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 520px; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); overflow: hidden;">
          
          <tr>
            <td style="background-color: #111827; padding: 28px 32px; text-align: center;">
              <span style="color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: 0.5px;">
                Meme Card Battle
              </span>
            </td>
          </tr>

          <tr>
            <td style="padding: 36px 32px 24px 32px; color: #1f2937;">
              <h1 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #111827;">
                Вход из нового браузера
              </h1>
              <p style="margin: 0 0 24px 0; font-size: 15px; line-height: 1.6; color: #4b5563;">
                Похоже, вы пытаетесь войти в свой аккаунт <strong>MCB</strong> с нового устройства или браузера. Чтобы подтвердить, что это вы, введите код ниже:
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" style="background-color: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 20px;">
                    <span style="font-family: 'Courier New', Courier, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #2563eb;">
                      ${reset_code}
                    </span>
                  </td>
                </tr>
              </table>

              <p style="margin: 24px 0 0 0; font-size: 13px; line-height: 1.5; color: #6b7280;">
                Код действителен в течение <strong>15 минут</strong>. Никому не сообщайте его — сотрудники поддержки никогда не запрашивают коды подтверждения.
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding: 0 32px;">
              <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 0;">
            </td>
          </tr>

          <tr>
            <td style="padding: 20px 32px 28px 32px; text-align: center;">
              <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #9ca3af;">
                Если вы не пытались войти в аккаунт, просто проигнорируйте это письмо или смените пароль в настройках безопасности.
              </p>
              <p style="margin: 12px 0 0 0; font-size: 12px; color: #9ca3af;">
                © ${new Date().getFullYear()} Meme Card Battle. Все права защищены.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

interface UserData {
  id: string;
  email: string;
  name: string;
  password: string;
  role: string;
  tokenVersion: string;
  refreshTokenHash: string;
}

interface CustomRequest extends Request {
  user?: UserData;
}

class AuthController {
  static SignInView = (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      res.set("Cache-Control", "no-store");
      res.set("Pragma", "no-cache");
      res.set("Expires", "0");
      if (req.cookies["refresh_token"]) {
        res.status(403).json({ error: "auth error" });
      } else {
        res.status(200).json({ success: "auth connect" });
      }
    } catch (err: any) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: err.message });
    }
  };

  static registerNewUser = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { name, email, password } = req.body;

      if (
        typeof name !== "string" ||
        typeof email !== "string" ||
        typeof password !== "string"
      ) {
        return res.status(400).json({ error: "Некорректный формат данных." });
      }

      const cleanName = name.trim();
      const normalizedName = cleanName.toLowerCase();
      const normalizedEmail = email.trim().toLowerCase();

      const [existingUser, existingUsername] = await Promise.all([
        UsersModel.findOne({ email: normalizedEmail }),
        UsersModel.findOne({ requestName: normalizedName }),
      ]);

      if (existingUser) {
        return res
          .status(400)
          .json({ error: "Этот адрес электронной почты уже зарегистрирован." });
      }

      if (existingUsername) {
        return res.status(400).json({ error: "Никнейм уже занят." });
      }

      const hashPassword = await bcrypt.hash(password, 8);

      const userIp = await getClientIp(req);

      const newUser = new UsersModel({
        name: cleanName,
        requestName: normalizedName,
        email: normalizedEmail,
        password: hashPassword,
        ip: userIp,
      });

      const accessToken = jwt.sign(
        {
          id: newUser.id,
          name: newUser.name,
          role: newUser.role,
          tokenVersion: newUser.tokenVersion,
        },
        ACCESS_TOKEN_SECRET,
        { expiresIn: "15m" },
      );

      const refreshToken = jwt.sign(
        {
          id: newUser.id,
          tokenVersion: newUser.tokenVersion,
        },
        REFRESH_TOKEN_SECRET,
        { expiresIn: "10d" },
      );

      const hash = crypto
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");

      newUser.refreshTokenHash = hash;
      await newUser.save();

      const isProd = process.env.NODE_ENV === "production";

      const cookieOptions = {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
      };

      res.cookie("access_token", accessToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("15m"),
      });
      res.cookie("refresh_token", refreshToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("10d"),
      });

      initLogger("info", `Пользователь ${newUser.name} создал аккаунт`);

      return res.status(200).json({
        success: "Успешная регистрация!",
        referer: "/play",
      });
    } catch (err: any) {
      if (err.code === 11000) {
        return res
          .status(400)
          .json({ error: "Пользователь с такими данными уже существует." });
      }
      console.error("Ошибка регистрации:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера." });
    }
  };

  static loginUser = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { email, password } = req.body;

      if (typeof email !== "string" || typeof password !== "string") {
        return res.status(400).json({ error: "Некорректный формат данных." });
      }

      const user = (await UsersModel.findOne({ email })) as UserData;

      if (!user) {
        return res.status(404).json({ error: "Неверный адрес или пароль." });
      }

      const pass = await bcrypt.compare(password, user.password);

      if (!pass) {
        return res.status(404).json({ error: "Неверный адрес или пароль." });
      }

      const accessToken = jwt.sign(
        {
          id: user.id,
          name: user.name,
          role: user.role,
          tokenVersion: user.tokenVersion,
        },
        ACCESS_TOKEN_SECRET,
        { expiresIn: "15m" },
      );

      const refreshToken = jwt.sign(
        {
          id: user.id,
          tokenVersion: user.tokenVersion,
        },
        REFRESH_TOKEN_SECRET,
        { expiresIn: "10d" },
      );

      const hash = crypto
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");
      console.log("auth hash", hash);
      user.refreshTokenHash = hash;

      (await user.save()) as UserData;

      const isProd = process.env.NODE_ENV === "production";

      const cookieOptions = {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
      };

      res.cookie("access_token", accessToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("15m"),
      });
      res.cookie("refresh_token", refreshToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("10d"),
      });

      initLogger("info", `Пользователь ${user.name} вошел в аккаунт`);

      return res
        .status(200)
        .json({ success: "Успешная авторизация!", referer: "/play" });
    } catch (err: any) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера." });
    }
  };

  static ChangePassword = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { old_password, new_password, confirm_password } = req.body;

      if (
        typeof old_password !== "string" ||
        typeof new_password !== "string" ||
        typeof confirm_password !== "string"
      ) {
        return res.status(400).json({ error: "Некорректный формат данных." });
      }

      const user = req.user as any;
      const userInfo = await UsersModel.findById(user.id);

      if (!userInfo) {
        return res.status(404).json({ error: "Пользователь не найден." });
      }

      if (!old_password || !new_password || !confirm_password) {
        return res
          .status(400)
          .json({ error: "Пожалуйста, заполните все поля ввода." });
      }

      if (new_password !== confirm_password) {
        return res.status(400).json({ error: "Пароли не совпадают." });
      }

      if (
        new_password.length < 6 ||
        new_password.length > 50 ||
        confirm_password.length < 6 ||
        confirm_password.length > 50
      ) {
        return res.status(400).json({
          error:
            "Пароль должен содержать минимум 6 символов и максимум 50 символов.",
        });
      }

      const pass = await bcrypt.compare(old_password, userInfo.password);

      if (!pass) {
        return res.status(400).json({ error: "Неверный старый пароль." });
      }

      const nextTokenVersion = (userInfo.tokenVersion || 0) + 1;
      const hashedPassword = await bcrypt.hash(new_password, 10);

      const accessToken = jwt.sign(
        {
          id: userInfo._id,
          name: userInfo.name,
          role: userInfo.role,
          tokenVersion: nextTokenVersion,
        },
        ACCESS_TOKEN_SECRET,
        { expiresIn: "15m" },
      );

      const refreshToken = jwt.sign(
        {
          id: userInfo._id,
          tokenVersion: nextTokenVersion,
        },
        REFRESH_TOKEN_SECRET,
        { expiresIn: "10d" },
      );

      const hash = crypto
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");

      const updatePassword = await UsersModel.findByIdAndUpdate(
        { _id: userInfo._id },
        {
          $set: {
            password: hashedPassword,
            tokenVersion: nextTokenVersion,
            refreshTokenHash: hash,
          },
        },
        { new: true },
      );

      if (!updatePassword) {
        return res.status(404).json({ error: "Пользователь не найден." });
      }

      const isProd = process.env.NODE_ENV === "production";

      const cookieOptions = {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
      };

      res.cookie("access_token", accessToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("15m"),
      });
      res.cookie("refresh_token", refreshToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("10d"),
      });

      return res.status(200).json({ success: "Пароль успешно изменён!" });
    } catch (err: any) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера." });
    }
  };

  static EmailSearch = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { email } = req.body;

      if (typeof email !== "string") {
        return res.status(400).json({ error: "Некорректный формат данных." });
      }

      const user_info = await UsersModel.findOne({ email: email });

      if (!user_info) {
        return res.status(404).json({ error: "Введённый адрес не найден." });
      }

      const userIp = await getClientIp(req);

      const password_resets = await PasswordResetsModel.findOne({
        user_ip: userIp,
      });

      if (password_resets) {
        return res.status(400).json({
          error: "Вы уже отправили код подтверждения. Повтроите попытку позже.",
        });
      }

      const recoveryEmail = encrypt(email);

      const randomNumber = generateRandomNumber().toString();

      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: process.env.USER,
          pass: process.env.PASS,
        },
      });

      const mainOptions = {
        from: process.env.USER,
        to: email,
        subject: "Ваш аккаунт | MCB",
        text: `Похоже, вы пытаетесь войти в аккаунт с нового устройства. Для этого вам понадобится код подтверждения: ${randomNumber}`,
        html: sendRecoveryHtml(randomNumber),
      };

      transporter.sendMail(mainOptions, (error, info) => {
        if (error) {
          console.log("Ошибка при отправке письма:", error);
          return res.status(500).json({ error: "Ошибка при отправке письма." });
        }

        console.log("Письмо отправлено:", info.response);

        const emailCode = new PasswordResetsModel({
          user_id: user_info.id,
          user_email: recoveryEmail,
          reset_code: randomNumber,
          user_ip: userIp,
        });

        emailCode.save();

        const isProd = process.env.NODE_ENV === "production";

        res.cookie("recovery_email", recoveryEmail, {
          httpOnly: true,
          path: "/",
          secure: isProd,
          sameSite: isProd ? ("none" as const) : ("lax" as const),
          maxAge: parseMaxAge("15m"),
        });

        return res.status(200).json({ success: "Письмо отправлено." });
      });
    } catch (err: any) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера." });
    }
  };

  static AccountRecovery = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { reset_code, new_password, confirm_password } = req.body;

      if (
        typeof reset_code !== "string" ||
        typeof new_password !== "string" ||
        typeof confirm_password !== "string"
      ) {
        return res.status(400).json({ error: "Некорректный формат данных." });
      }

      const user_email_cookie = req.cookies["recovery_email"];

      const user_recovery = await PasswordResetsModel.findOne({
        user_email: user_email_cookie,
      });

      if (!user_recovery) {
        return res.status(404).json({ error: "Пользователь не найден." });
      }

      if (user_recovery.reset_code !== reset_code) {
        return res.status(404).json({ error: "Код восстановления не найден." });
      }

      if (new_password !== confirm_password) {
        return res.status(404).json({ error: "Пароли не совпадают." });
      }

      const user_info = await UsersModel.findById(user_recovery.user_id);

      const nextTokenVersion = (user_info.tokenVersion || 0) + 1;
      const hashedPassword = await bcrypt.hash(new_password, 10);

      const accessToken = jwt.sign(
        {
          id: user_info._id,
          name: user_info.name,
          role: user_info.role,
          tokenVersion: nextTokenVersion,
        },
        ACCESS_TOKEN_SECRET,
        { expiresIn: "15m" },
      );

      const refreshToken = jwt.sign(
        {
          id: user_info._id,
          tokenVersion: nextTokenVersion,
        },
        REFRESH_TOKEN_SECRET,
        { expiresIn: "10d" },
      );

      const hash = crypto
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");

      const updatePassword = await UsersModel.findByIdAndUpdate(
        { _id: user_info._id },
        {
          $set: {
            password: hashedPassword,
            tokenVersion: nextTokenVersion,
            refreshTokenHash: hash,
          },
        },
        { new: true },
      );

      if (!updatePassword) {
        return res.status(404).json({ error: "Пользователь не найден." });
      }

      await PasswordResetsModel.findOneAndDelete({
        user_email: user_email_cookie,
      });

      const isProd = process.env.NODE_ENV === "production";

      const cookieOptions = {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
      };

      res.cookie("access_token", accessToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("15m"),
      });
      res.cookie("refresh_token", refreshToken, {
        ...cookieOptions,
        maxAge: parseMaxAge("10d"),
      });
      
      res.clearCookie("recovery_email", cookieOptions);
      res.clearCookie("active_session", cookieOptions);

      initLogger(
        "info",
        `Пользователь ${user_info.name} изменил пароль от аккаунта.`,
      );

      return res.status(200).json({
        success: "Пароль успешно восстановлен!",
        referer: "/play",
      });
    } catch (err: any) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера." });
    }
  };

  static logout = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const user = req.user as any;

      const isProd = process.env.NODE_ENV === "production";

      const cookieOptions = {
        httpOnly: true,
        // secure: true,
        // sameSite: "none" as const,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
      };

      res.clearCookie("access_token", cookieOptions);
      res.clearCookie("refresh_token", cookieOptions);

      initLogger("info", `Пользователь ${user.name} вышел из аккаунта`);
      return res.status(200).json({ success: "Вы вышли из системы" });
    } catch (err: any) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: err.message });
    }
  };

  static logoutAllAccounts = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const user = req.user as any;
      const userInfo = await UsersModel.findById(user.id);

      if (!userInfo) {
        return res.status(404).json({ error: "Пользователь не найден" });
      }

      userInfo.tokenVersion = (userInfo.tokenVersion || 0) + 1;

      await UsersModel.findByIdAndUpdate(
        { _id: userInfo._id },
        {
          $set: { tokenVersion: userInfo.tokenVersion },
        },
        { new: true },
      );

      initLogger("info", `Пользователь ${user.name} вышел со всех устройств.`);

      return res
        .status(200)
        .json({ success: "Успешный выход со всех аккаунтов!" });
    } catch (err: any) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: err.message });
    }
  };
}

export default AuthController;
