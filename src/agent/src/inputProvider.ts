/**
 * Input provider abstraction for the CLI's human-approval prompts.
 *
 * Node's `readline/promises` interface has a known quirk: when stdin is piped (non-TTY) rather than
 * a real terminal, the interface can close itself once the underlying stream hits EOF even if
 * several lines of input are still buffered and unconsumed — a later `.question()` call then throws
 * `ERR_USE_AFTER_CLOSE` instead of returning the next buffered line. That makes the CLI impossible to
 * drive from a script (useful for automated smoke tests of the approval gate).
 *
 * This module sidesteps the bug: for a real TTY it behaves exactly like `readline/promises`; for
 * piped/non-TTY input it reads all of stdin up front, splits it into lines, and serves them from an
 * in-memory queue instead of re-reading the (by-then-closed) stream.
 */
import readline from "node:readline/promises";

export interface InputProvider {
  question(prompt: string): Promise<string>;
  close(): void;
}

class TtyInputProvider implements InputProvider {
  private readonly rl: readline.Interface;

  constructor() {
    this.rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  }

  question(prompt: string): Promise<string> {
    return this.rl.question(prompt);
  }

  close(): void {
    this.rl.close();
  }
}

class ScriptedInputProvider implements InputProvider {
  private lines: string[] = [];
  private index = 0;
  private ready: Promise<void>;

  constructor() {
    this.ready = this.readAll();
  }

  private async readAll(): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(chunk as Buffer);
    }
    this.lines = Buffer.concat(chunks)
      .toString("utf8")
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0);
  }

  async question(prompt: string): Promise<string> {
    await this.ready;
    const line = this.lines[this.index++];
    if (line === undefined) {
      // No more scripted input: behave like the user typing "exit" rather than crashing.
      process.stdout.write(`${prompt}exit\n`);
      return "exit";
    }
    process.stdout.write(`${prompt}${line}\n`);
    return line;
  }

  close(): void {
    // Nothing to tear down — stdin was already fully drained.
  }
}

export function createInputProvider(): InputProvider {
  return process.stdin.isTTY ? new TtyInputProvider() : new ScriptedInputProvider();
}
