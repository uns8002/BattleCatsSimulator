import type { CharacterFormDto as Form } from '../api/characterDto';
import { effectDisplayName } from '../model/effectDisplayName';
import type { EffectTargetMasterDto } from '../api/characterDto';
import { CharacterTraitSection } from './CharacterTraitSection';
export function CharacterTargetsAndEffects({
  form,
  targets = [],
}: {
  form: Form;
  targets?: EffectTargetMasterDto[];
}) {
  return (
    <>
      <CharacterTraitSection
        title="ターゲット"
        entries={
          form.effect_targets?.map((target) => ({
            id: target.form_effect_target_id,
            name: target.effect_target_name,
            imageKey: target.image_url,
            parameters: null,
          })) ?? null
        }
      />
      <CharacterTraitSection
        title="効果"
        entries={
          form.effects?.map((effect) => ({
            id: effect.form_effect_id,
            name: effectDisplayName(effect.effect_name, effect.parameter_values, targets),
            imageKey: effect.image_url,
            parameters: effect.parameter_values,
            attackOrder: effect.attack_order,
          })) ?? null
        }
      />
    </>
  );
}
