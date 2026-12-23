import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { TextAreaField } from '@/components/ui/input'
import { toLocalPhone } from '@/features/app/fields'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage } from '@/lib/errors'
import { useMember, usePhotoUrls, useTrainers, useUpdateMember, type Member } from './api'
import { MemberBasics, MemberMoreDetails, PhotoPicker } from './components'
import { usePhoneDuplicate } from './hooks'
import { memberFieldsSchema, memberFieldsToRow, type MemberFieldsValues } from './schemas'

export default function EditMemberPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { memberId = '' } = useParams()
  const { gym, readOnly } = useOwnerGym()
  const detail = useMember(gym.id, memberId)
  const back = () => void navigate(`/app/members/${memberId}`)

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader title={t('members.editTitle')} onBack={back} />
      {detail.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {detail.isLoadingError && <FormError message={errorMessage(detail.error)} />}
      {readOnly && <FormError message={t('app.readOnlyHint')} />}
      {detail.data && !readOnly && (
        <EditForm gymId={gym.id} member={detail.data.member} onDone={back} />
      )}
    </div>
  )
}

function EditForm({
  gymId,
  member,
  onDone,
}: {
  gymId: string
  member: Member
  onDone: () => void
}) {
  const { t } = useTranslation()
  const trainers = useTrainers(gymId)
  const update = useUpdateMember(gymId, member.id)
  const photoUrl = usePhotoUrls(gymId, [member.photo_url])
  const phoneDup = usePhoneDuplicate(gymId, member.id)
  const [photo, setPhoto] = useState<File | null>(null)
  const [notes, setNotes] = useState(member.notes ?? '')
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm<MemberFieldsValues>({
    resolver: zodResolver(memberFieldsSchema),
    defaultValues: {
      full_name: member.full_name,
      phone: toLocalPhone(member.phone),
      gender: member.gender ?? '',
      join_date: member.join_date,
      dob: member.dob ?? '',
      cnic: member.cnic ?? '',
      emergency_contact: member.emergency_contact ?? '',
      goal: member.goal ?? '',
      health_notes: member.health_notes ?? '',
      trainer_id: member.trainer_id ?? '',
    },
  })

  const onSubmit = async (v: MemberFieldsValues) => {
    setFormError(null)
    try {
      await update.mutateAsync({
        values: { ...memberFieldsToRow(v), notes: notes.trim() || null },
        photo,
      })
      toast.success(t('members.saved'))
      onDone()
    } catch (e) {
      console.error(e)
      setFormError(errorMessage(e))
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <PhotoPicker
          name={member.full_name}
          currentUrl={member.photo_url ? photoUrl.data?.[member.photo_url] : null}
          file={photo}
          onChange={setPhoto}
        />
        <MemberBasics
          form={form}
          dupes={phoneDup.dupes}
          onPhoneBlur={(p) => void phoneDup.check(p)}
        />
      </Card>
      <Card className="flex flex-col gap-4">
        <SectionHeader title={t('members.form.moreDetails')} />
        <MemberMoreDetails form={form} trainers={trainers.data} />
        <TextAreaField
          label={t('members.tabs.notes')}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
        />
      </Card>
      {formError && <FormError message={formError} />}
      <Button type="submit" size="lg" block disabled={form.formState.isSubmitting}>
        {t('common.save')}
      </Button>
    </form>
  )
}
