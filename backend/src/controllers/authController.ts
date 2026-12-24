import type { NextFunction, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { loginSchema, signupSchema } from "@krikbuzz/shared";
import { prisma } from "../config/prisma";
import { AppError } from "../middleware/errorHandler";
import { type AuthenticatedRequest, signAuthToken } from "../middleware/auth";

export async function signup(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = signupSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(409, "An account with this email already exists", "EMAIL_EXISTS");
    }

    const passwordHash = await bcrypt.hash(parsed.password, 10);
    // Public registration strictly creates fan accounts; admin privileges are never accepted from body
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: parsed.name.trim(),
        passwordHash,
        role: "fan",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        totalPoints: true,
      },
    });

    const token = signAuthToken({
      id: user.id,
      name: user.name,
      email: user.email,
      role: "fan",
      totalPoints: user.totalPoints,
    });

    res.status(201).json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: "fan",
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = loginSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (!user) {
      throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    const valid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    const token = signAuthToken({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      totalPoints: user.totalPoints,
    });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        totalPoints: user.totalPoints,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function me(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, "Authentication required", "UNAUTHORIZED");
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        totalPoints: true,
        createdAt: true,
        _count: {
          select: {
            predictions: true,
            chatMessages: true,
          },
        },
      },
    });

    if (!user) {
      throw new AppError(404, "User not found", "NOT_FOUND");
    }

    res.json({ user });
  } catch (err) {
    next(err);
  }
}
