import { Request, Response, NextFunction } from "express";
import UsersModel from "../../models/UsersModel";
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";

import { initLogger } from "../../config/ConfigLogger";

require("dotenv").config();

const { ACCESS_TOKEN_SECRET, REFRESH_TOKEN_SECRET } = process.env;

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

// interface AccessPayload {
//   id: string;
//   name: string;
//   role: string;
//   tokenVersion: number;
// }

// interface RefreshPayload {
//   id: string;
//   tokenVersion: number;
// }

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

      const newUser = new UsersModel({
        name: cleanName,
        requestName: normalizedName,
        email: normalizedEmail,
        password: hashPassword,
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

      res.cookie("access_token", accessToken, {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
        maxAge: parseMaxAge("15m"),
      });

      res.cookie("refresh_token", refreshToken, {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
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

      const isProd = process.env.NODE_ENV === "production";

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

      res.cookie("access_token", accessToken, {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
        maxAge: parseMaxAge("15m"),
      });

      res.cookie("refresh_token", refreshToken, {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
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
            refreshTokenHash: hash
          },
        },
        { new: true },
      );

      if (!updatePassword) {
        return res.status(404).json({ error: "Пользователь не найден." });
      }

      const isProd = process.env.NODE_ENV === "production";

      res.cookie("access_token", accessToken, {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
        maxAge: parseMaxAge("15m"),
      });
      res.cookie("refresh_token", refreshToken, {
        httpOnly: true,
        path: "/",
        secure: isProd,
        sameSite: isProd ? ("none" as const) : ("lax" as const),
        maxAge: parseMaxAge("10d"),
      });

      return res.status(200).json({ success: "Пароль успешно изменён!" });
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
