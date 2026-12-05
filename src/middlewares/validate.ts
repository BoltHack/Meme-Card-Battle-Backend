import { Request, Response, NextFunction } from "express";

import Joi from "joi";

class Validate {
  static ValidateRegister = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const Schema = Joi.object({
        name: Joi.string()
          .trim()
          .min(3)
          .max(20)
          .pattern(/^[A-Za-z0-9]+$/)
          .required()
          .messages({
            "string.empty": "Пожалуйста, укажите ваш никнейм.",
            "string.min": "Никнейм должен содержать минимум 3 символа.",
            "string.max": "Никнейм не должен превышать 20 символов.",
            "string.pattern.base":
              "Никнейм может содержать только латинские буквы и цифры.",
          }),
        email: Joi.string()
          .trim()
          .lowercase()
          .min(5)
          .max(100)
          .email()
          .required()
          .messages({
            "string.empty": "Пожалуйста, укажите адрес электронной почты.",
            "string.email":
              "Пожалуйста, введите корректный адрес электронной почты.",
            "string.max": "Адрес электронной почты слишком длинный.",
          }),
        password: Joi.string().min(6).max(72).required().messages({
          "string.empty": "Пожалуйста, введите пароль.",
          "string.min": "Пароль должен содержать как минимум 6 символов.",
          "string.max": "Пароль не должен превышать 72 символа.",
        }),
        confirmPassword: Joi.string()
          .valid(Joi.ref("password"))
          .required()
          .messages({
            "any.required": "Пожалуйста, подтвердите пароль.",
            "string.empty": "Пожалуйста, подтвердите пароль.",
            "any.only": "Пароли не совпадают.",
          }),
      })
        .messages({
          "any.required": "Пожалуйста, заполните все поля ввода.",
        })
        .options({ stripUnknown: true });

      let { error, value } = Schema.validate(req.body);
      if (error) {
        return res.status(400).json({ error: error.details[0].message });
      }      

      req.body = value;
      next();
    } catch (error: any) {
      console.log("validate error:", error);
      return res.status(500).json({ error: error.message });
    }
  };

  static ValidateLogin = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const Schema = Joi.object({
        email: Joi.string()
          .trim()
          .lowercase()
          .max(100)
          .email()
          .required()
          .messages({
            "string.email": "Некорректный формат электронной почты.",
            "string.empty": "Пожалуйста, заполните все поля ввода.",
            "any.required": "Пожалуйста, заполните все поля ввода.",
          }),
        password: Joi.string().min(1).max(128).required().messages({
          "string.empty": "Пожалуйста, заполните все поля ввода.",
          "any.required": "Пожалуйста, заполните все поля ввода.",
        }),
      }).options({ stripUnknown: true });

      const { error, value } = Schema.validate(req.body);

      if (error) {
        return res.status(400).json({ error: error.message });
      }

      req.body = value;
      next();
    } catch (error: any) {
      console.error("validate error:", error);
      return res.status(500).json({ error: error.message });
    }
  };
}

export default Validate;
