import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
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

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return Response.json({ error: "JSON inválido." }, { status: 400, headers: cors }); }

  const profileId = typeof body.profile_id === "string" ? body.profile_id : "";
  if (!profileId) {
    return Response.json({ error: "Perfil ativo em falta." }, { status: 400, headers: cors });
  }
  const { data: profileAllowed, error: profileError } = await userClient.rpc("has_profile_access", { p_profile_id: profileId });
  if (profileError || !profileAllowed) {
    return Response.json({ error: "Este perfil não está desbloqueado ou não tens acesso." }, { status: 403, headers: cors });
  }

  const types = ["flashcards", "quiz", "mnemonics", "glossary", "exercises", "exam"];
  const year = Number(body.academic_year);
  const semester = Number(body.semester);
  const course = typeof body.course === "string" ? body.course.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!types.includes(String(body.content_type)) || ![1,2,3,4].includes(year) ||
      ![1,2].includes(semester) || !course || !title || !body.content ||
      typeof body.content !== "object" || Array.isArray(body.content)) {
    return Response.json({ error: "Campos ou formato de conteúdo inválidos." }, { status: 400, headers: cors });
  }

  const { data: row, error: insertError } = await adminClient
    .from("study_content")
    .insert({
      profile_id: profileId,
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
