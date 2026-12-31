export type CliInstallPlatform = 'windows' | 'mac' | 'linux';

export interface CliInstallCommand {
  platform: CliInstallPlatform;
  label: string;
  prompt: string;
  command: string;
}

export const getCliInstallCommand = (): CliInstallCommand | null => {
  if (typeof navigator === 'undefined') return null;

  const userAgent = navigator.userAgent;
  if (/Windows NT/i.test(userAgent)) {
    return {
      platform: 'windows',
      label: 'Windows · PowerShell',
      prompt: 'PS>',
      command: '[Net.ServicePointManager]::SecurityProtocol = 3072; irm https://acos.yashbaviskar.me/install.ps1 | iex',
    };
  }
  if (/Macintosh|Mac OS X/i.test(userAgent) && navigator.maxTouchPoints <= 1) {
    return {
      platform: 'mac',
      label: 'macOS · Terminal',
      prompt: '$',
      command: 'curl -fsSL https://acos.yashbaviskar.me/install.sh | bash',
    };
  }
  if (/Linux|CrOS/i.test(userAgent) && !/Android/i.test(userAgent)) {
    return {
      platform: 'linux',
      label: 'Linux · Terminal',
      prompt: '$',
      command: 'curl -fsSL https://acos.yashbaviskar.me/install.sh | bash',
    };
  }
  return null;
};
