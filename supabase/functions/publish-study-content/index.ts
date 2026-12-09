import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://mariana200709-ctrl.github.io",
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (origin && origin !== "https://mariana200709-ctrl.github.io") {
    return Response.json({ error: "Origin não autorizado." }, { status: 403, headers: cors });
  }
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: cors });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return Response.json({ error: "Sessão em falta." }, { status: 401, headers: cors });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const adminClient = createClient(url, serviceKey);

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return Response.json({ error: "Sessão inválida." }, { status: 401, headers: cors });
  }

  const { data: allowed, error: accessError } = await userClient.rpc("has_club_access");
  if (accessError || !allowed) {
    return Response.json({ error: "Sem autorização para publicar conteúdos." }, { status: 403, headers: cors });
  }

  const { data: currentProfile, error: profileError } = await userClient.rpc("current_club_profile_id");
  if (profileError || !currentProfile) {
    return Response.json({ error: "Desbloqueia primeiro o teu perfil." }, { status: 403, headers: cors });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return Response.json({ error: "JSON inválido." }, { status: 400, headers: cors }); }

  const types = ["flashcards", "quiz", "mnemonics", "glossary", "exercises", "exam"];
  const year = Number(body.academic_year);
  const semester = Number(body.semester);
  const course = typeof body.course === "string" ? body.course.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!types.includes(String(body.content_type)) || ![1,2,3,4].includes(year) ||
      ![1,2].includes(semester) || !course || course.length > 150 ||
      !title || title.length > 200 || !body.content ||
      typeof body.content !== "object" || Array.isArray(body.content)) {
    return Response.json({ error: "Campos ou formato de conteúdo inválidos." }, { status: 400, headers: cors });
  }

  const { data: row, error: insertError } = await adminClient
    .from("study_content")
    .insert({
      profile_id: currentProfile,
      academic_year: year,
      semester,
      course,
      content_type: body.content_type,
      title,
      content: body.content,
      source_material_ids: Array.isArray(body.source_material_ids) ? body.source_material_ids : [],
      created_by: userData.user.id,
    })
    .select("id, title, course, content_type, created_at")
    .single();

  if (insertError) {
    return Response.json({ error: "Não foi possível guardar o conteúdo.", detail: insertError.message }, { status: 500, headers: cors });
  }
  return Response.json({ success: true, item: row }, { headers: cors });
});