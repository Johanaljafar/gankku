import { useLocalSearchParams } from "expo-router";

import { CommunityView } from "@/src/components/community-view";

export default function PageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityView kind="page" id={id} />;
}
