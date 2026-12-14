import { displayLessons } from "@/lib/monthCalendar";
import { isCalendarMonth, tagMonth } from "@/lib/monthlyTimetable";
import { calendarFor } from "@/lib/server/monthlyTimetable";

type Database = Parameters<typeof calendarFor>[0];
type Tag = {id:string;name:string};

// Called only after the existing portal manager check. Never fall back to a name,
// the current tag or an arbitrary active version from a different month.
export async function feeMonth(db: Database, params: URLSearchParams) {
  const studentId = params.get("firebaseStudentId")?.trim() ?? "";
  const month = params.get("month") ?? "";
  if (!studentId || studentId.length > 200 || studentId.includes("/") || !isCalendarMonth(month))
    return { status:400, body:{error:"학생과 계산 월을 확인해 주세요."} };
  const {data:students,error} = await db.from("students").select("id")
    .eq("is_active",true).eq("firebase_student_id",studentId).limit(2);
  if (error) throw error;
  if (students?.length !== 1)
    return {status:409,body:{error:students?.length ? "싱크로에스에 같은 학생 ID가 중복 연결되어 있습니다." : "싱크로에스에서 등록 학생 연결을 확인해 주세요."}};
  const id:string = students[0].id;
  const {data,error:tagError} = await db.from("schedule_tags").select("id,name")
    .eq("is_active",true).order("sort_order",{ascending:true});
  if (tagError) throw tagError;
  const tags:Tag[] = (data ?? []).map(({id,name}:Tag)=>({id,name}))
    .filter((t:Tag)=>!tagMonth(t.name)||tagMonth(t.name)===month);
  const matches = tags.filter(t=>tagMonth(t.name)===month);
  tags.push({id:"unclassified",name:"미분류"});
  const key = params.get("tagId");
  const tag = key ? tags.find(t=>t.id===key) : matches.length===1 ? matches[0] : undefined;
  if (!tag) return {status:200,body:{studentId,month,tags,chooseTag:true}};
  const result = await calendarFor(db,tag.id==="unclassified"?null:tag.id,month,"student",id);
  if (result.missing) return {status:409,body:{error:"원본 수업 정보가 누락되었습니다. 싱크로에스에서 시간표를 확인해 주세요."}};
  // Use exactly the visible monthly occurrences. Blocks, availability, notes and other
  // students are never returned. An overlapping absence requires an explicit decision.
  const lessons = displayLessons(result.lessons,true).map(row=>{
    if (!row.studentIds.includes(id) || !row.classDate.startsWith(month+"-")) throw Error("scope");
    return {
      date:row.classDate,start:row.startTime,end:row.endTime,subject:row.displaySubject||row.subjectName,
      originalSubject:row.subjectName,teacher:row.instructorName,type:row.classTypeLabel||row.classTypeCode,
      teacherId:row.instructorId,source:row.source,holiday:!!row.holidayConfirmed,
      changed:!!row.adjustmentId,conflict:!!row.warning,absence:!!row.absenceByStudent?.[id]?.length
    };
  });
  return {status:200,body:{studentId,month,tags,tag,lessons}};
}
