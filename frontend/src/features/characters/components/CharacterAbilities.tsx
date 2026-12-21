import type { CharacterFormDto as Form } from '../api/characterDto';
import { CharacterTraitSection } from './CharacterTraitSection';

export function CharacterAbilities({ form }: { form: Form }) {
  return (
    <CharacterTraitSection
      title="能力"
      entries={
        form.abilities?.map((ability) => ({
          id: ability.form_ability_id,
          name: ability.ability_name,
          imageKey: ability.image_url,
          parameters: ability.parameter_values,
        })) ?? null
      }
    />
  );
}
