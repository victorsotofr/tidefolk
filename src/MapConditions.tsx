export function MapConditions({ exposure }: { exposure?: [number, number] }) {
  return (
    <span className={exposure ? 'exposure-key mapped' : 'exposure-key'}>
      {exposure ? 'Preferred swell on map' : 'Exposure unknown'}
    </span>
  );
}
