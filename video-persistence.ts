import { supabase } from "@/integrations/supabase/client";

const BUCKET = "video-assets";

export type SequenceImage = {
  file?: File;
  url: string;
  name: string;
  position: number; // 1..10
};

/** Sube una imagen al bucket y devuelve la URL pública. */
export async function uploadSequenceImage(
  file: File,
  videoId: string,
  position: number,
): Promise<string> {
  const ext = file.name.split(".").pop() ?? "bin";
  const path = `${videoId}/${String(position).padStart(2, "0")}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Crea el registro `videos` con el prompt aprobado y estilo. */
export async function createVideoRecord(input: {
  promptOriginal: string;
  promptEnriquecido: string;
  estilo: string;
}): Promise<string> {
  const { data, error } = await supabase
    .from("videos")
    .insert({
      prompt_original: input.promptOriginal,
      prompt_enriquecido: input.promptEnriquecido,
      estilo_seleccionado: input.estilo,
      status: "pending",
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

/** Sube todas las imágenes y persiste su orden 1..N en `video_images`. */
export async function persistSequenceImages(
  videoId: string,
  images: { file: File; position: number }[],
): Promise<void> {
  const rows = await Promise.all(
    images.map(async ({ file, position }) => ({
      video_id: videoId,
      storage_url: await uploadSequenceImage(file, videoId, position),
      position_order: position,
    })),
  );
  const { error } = await supabase.from("video_images").insert(rows);
  if (error) throw error;
}

/** Marca el video como completado y guarda la URL final. */
export async function markVideoCompleted(videoId: string, videoUrl: string) {
  const { error } = await supabase
    .from("videos")
    .update({ status: "completed", video_url: videoUrl })
    .eq("id", videoId);
  if (error) throw error;
}

export async function markVideoFailed(videoId: string) {
  await supabase.from("videos").update({ status: "failed" }).eq("id", videoId);
}
/**
 * Define la estructura exacta 'ImageUrl' requerida por el esquema tipado de xAI.
 * Esto evita el error 422 de deserialización al estructurar la URL dentro de un objeto.
 */
export type GrokImageUrl = {
  url: string;
};

/**
 * Recupera las URLs de las imágenes de un video ordenadas por su posición 
 * y las transforma al formato estructurado que espera la API de Grok.
 */
export async function getFormattedImagesForGrok(videoId: string): Promise<GrokImageUrl[]> {
  const { data, error } = await supabase
    .from("video_images")
    .select("storage_url")
    .eq("video_id", videoId)
    .order("position_order", { ascending: true });

  if (error) throw error;

  // Transformación crítica: De string puro a la estructura esperada { url: string }
  return data.map((img) => ({
    url: img.storage_url,
  }));
}
