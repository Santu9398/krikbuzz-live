export interface SeedPlayerDef {
  name: string;
  role: string;
  battingOrder: number;
  battingStyle: string;
  bowlingStyle?: string;
}

export interface SeedTeamDef {
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  logoCode: string;
  players: SeedPlayerDef[];
}

export const DEMO_TEAMS: readonly SeedTeamDef[] = [
  {
    name: "Hyderabad Hawks",
    shortName: "HYD",
    primaryColor: "#10B981",
    secondaryColor: "#064E3B",
    logoCode: "HAWKS",
    players: [
      { name: "Rohan Verma", role: "BATTER", battingOrder: 1, battingStyle: "Right-hand bat" },
      { name: "Karthik Reddy", role: "WICKET_KEEPER", battingOrder: 2, battingStyle: "Left-hand bat" },
      { name: "Siddharth Rao", role: "BATTER", battingOrder: 3, battingStyle: "Right-hand bat" },
      { name: "Vikramaditya Nair", role: "BATTER", battingOrder: 4, battingStyle: "Right-hand bat" },
      { name: "Arjun Deshmukh", role: "ALL_ROUNDER", battingOrder: 5, battingStyle: "Left-hand bat", bowlingStyle: "Left-arm orthodox" },
      { name: "Nikhil Varma", role: "ALL_ROUNDER", battingOrder: 6, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm medium" },
      { name: "Tarun Teja", role: "ALL_ROUNDER", battingOrder: 7, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm offbreak" },
      { name: "Pranav Kulkarni", role: "BOWLER", battingOrder: 8, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm fast" },
      { name: "Harsha Vardhan", role: "BOWLER", battingOrder: 9, battingStyle: "Left-hand bat", bowlingStyle: "Left-arm fast-medium" },
      { name: "Imran Qureshi", role: "BOWLER", battingOrder: 10, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm legbreak" },
      { name: "Deepak Chawla", role: "BOWLER", battingOrder: 11, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm fast" },
    ],
  },
  {
    name: "Bengaluru Blazers",
    shortName: "BLR",
    primaryColor: "#FBBF24",
    secondaryColor: "#1E293B",
    logoCode: "BLAZE",
    players: [
      { name: "Aditya Hegde", role: "BATTER", battingOrder: 1, battingStyle: "Right-hand bat" },
      { name: "Prashanth Gowda", role: "WICKET_KEEPER", battingOrder: 2, battingStyle: "Right-hand bat" },
      { name: "Devansh Kapoor", role: "BATTER", battingOrder: 3, battingStyle: "Left-hand bat" },
      { name: "Manish Bhat", role: "BATTER", battingOrder: 4, battingStyle: "Right-hand bat" },
      { name: "Shreyas Menon", role: "ALL_ROUNDER", battingOrder: 5, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm offbreak" },
      { name: "Raghavendra Shetty", role: "ALL_ROUNDER", battingOrder: 6, battingStyle: "Left-hand bat", bowlingStyle: "Left-arm medium" },
      { name: "Kiran Acharya", role: "ALL_ROUNDER", battingOrder: 7, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm legbreak" },
      { name: "Varun Joshi", role: "BOWLER", battingOrder: 8, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm fast" },
      { name: "Chetan Murthy", role: "BOWLER", battingOrder: 9, battingStyle: "Left-hand bat", bowlingStyle: "Left-arm fast" },
      { name: "Suhas Nayak", role: "BOWLER", battingOrder: 10, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm medium-fast" },
      { name: "Yashwanth Kumar", role: "BOWLER", battingOrder: 11, battingStyle: "Right-hand bat", bowlingStyle: "Right-arm legbreak" },
    ],
  },
];
