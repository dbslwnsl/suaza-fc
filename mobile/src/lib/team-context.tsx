import { createContext, useCallback, useContext, useEffect, useState } from "react";

import { getMyTeams, type MyTeam } from "./teams";

type TeamState = {
  team: MyTeam | null;
  teams: MyTeam[];
  loading: boolean;
  error: string | null;
  /** 다른 팀으로 전환. 웹은 쿠키로 기억하지만 앱은 아직 세션 안에서만 유지한다. */
  select: (teamId: string) => void;
  reload: () => Promise<void>;
};

const TeamContext = createContext<TeamState>({
  team: null,
  teams: [],
  loading: true,
  error: null,
  select: () => {},
  reload: async () => {},
});

export function TeamProvider({ children }: { children: React.ReactNode }) {
  const [teams, setTeams] = useState<MyTeam[]>([]);
  const [team, setTeam] = useState<MyTeam | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setError(null);
      const list = await getMyTeams();
      setTeams(list);
      // 이미 고른 팀이 목록에 남아 있으면 유지한다.
      setTeam((cur) => list.find((t) => t.id === cur?.id) ?? list[0] ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "팀 정보를 불러오지 못했습니다.");
    }
  }, []);

  useEffect(() => {
    reload().finally(() => setLoading(false));
  }, [reload]);

  const select = useCallback(
    (teamId: string) => {
      setTeam(teams.find((t) => t.id === teamId) ?? null);
    },
    [teams],
  );

  return (
    <TeamContext.Provider value={{ team, teams, loading, error, select, reload }}>
      {children}
    </TeamContext.Provider>
  );
}

export function useTeam() {
  return useContext(TeamContext);
}
