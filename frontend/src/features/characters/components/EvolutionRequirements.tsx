import type { CharacterFormDto } from '../api/characterDto';
import { AssetImage } from '../../../shared/ui/AssetImage';

const DEFAULT_REQUIRED_LEVELS: Record<number, number> = { 2: 10, 3: 30, 4: 60 };

export function EvolutionRequirements({ form }: { form: CharacterFormDto }) {
  const requiredLevel = form.required_level ?? DEFAULT_REQUIRED_LEVELS[form.form_number];
  const hasLevel = requiredLevel !== undefined && requiredLevel > 0;
  const hasStage = form.required_stage_id !== null;
  const materials = form.materials ?? [];
  return (
    <div className="evolution">
      <span>進化条件</span>
      {hasLevel && <strong>Lv.{requiredLevel}</strong>}
      {hasStage && <span>ステージID {form.required_stage_id} のクリア</span>}
      {!hasLevel && !hasStage && materials.length === 0 &&
        (form.materials === null ? (
          <span className="unknown">素材情報未提供</span>
        ) : (
          <strong>条件なし</strong>
        ))}
      {materials.length > 0 && (
        <div className="evolution-materials" aria-label="進化素材">
          {materials.map((material) => (
            <span
              className="evolution-material"
              key={material.form_material_id}
              title={material.material_name}
            >
              <span className="evolution-material-image">
                <AssetImage
                  imageKey={material.image_url}
                  name={material.material_name}
                  fallbackText={material.material_name}
                />
              </span>
              <span>×{material.required_quantity}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
