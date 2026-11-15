import { useLocalSearchParams } from "expo-router";

import { CommunityView } from "@/src/components/community-view";

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CommunityView kind="group" id={id} />;
}
